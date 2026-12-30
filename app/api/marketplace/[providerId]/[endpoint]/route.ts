import { NextRequest, NextResponse } from 'next/server';
import { decryptListingSecretForCall, findListingByProxy, recordMarketplaceCall } from '@/lib/marketplaceDb';
import { getSellerAddress, protectWithX402 } from '@/lib/x402Server';
import { redactSecretsFromString } from '@/lib/secretCrypto';
import { MARKETPLACE_PLATFORM_FEE_PERCENT } from '@/lib/marketplaceConfig';
import { checkRateLimitPersisted } from '@/lib/rateLimitPg';
import { safeUpstreamFetch } from '@/lib/ssrf';
import {
  checkLlmTokenCap,
  computeFeeSplitAtomic,
  executeConsumerRefund,
  executeProviderPayout,
} from '@/lib/payoutService';
import {
  pgGetDailyPaidUsdc,
  pgGetPayoutByPaymentId,
  pgGetRefundByPaymentId,
  pgSaveRefund,
  pgUpdateOrSavePayoutState,
} from '@/lib/postgres';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function handleProxy(
  req: NextRequest,
  context: { params: { providerId: string; endpoint: string } }
) {
  const { providerId, endpoint } = context.params;
  const listing = await findListingByProxy(providerId, endpoint);

  if (!listing) {
    return NextResponse.json({ error: 'Marketplace endpoint not found' }, { status: 404 });
  }

  if (listing.status !== 'live') {
    return NextResponse.json(
      { error: `Marketplace listing is currently ${listing.status}` },
      { status: 503 }
    );
  }

  const rl = await checkRateLimitPersisted(`listing:${listing.id}`, listing.rateLimitPerMin, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Provider listing rate limit exceeded. Please retry shortly.', code: 'RATE_LIMITED' },
      { status: 429 }
    );
  }

  const proxyPath = `/api/marketplace/${providerId}/${endpoint}`;
  // Option 1 (Gateway Escrow): consumer pays gateway escrow address; gateway retains 10% fee and pays provider 90% net.
  // Hybrid Refund: for 'exact', verify first and defer settlement until upstream returns 2xx.
  const authResult = await protectWithX402(req, proxyPath, {
    pricing: {
      priceUsd: `$${listing.priceUsdc}`,
      atomicAmount: listing.atomicAmount,
      description: listing.description,
    },
    payTo: getSellerAddress(),
    deferExactSettlement: true,
  });

  if (!authResult.success) {
    return authResult.response;
  }

  let bodyText: string | undefined;
  if (req.method === 'POST') {
    bodyText = await req.text();
    const tokenCapCheck = checkLlmTokenCap(listing.maxTokens, bodyText);
    if (!tokenCapCheck.allowed) {
      if (authResult.abortDeferredExact) {
        await authResult.abortDeferredExact(`TOKEN_CAP_EXCEEDED: requested ${tokenCapCheck.requested} > cap ${tokenCapCheck.cap}`);
      }
      return NextResponse.json(
        {
          error: `Requested max_tokens (${tokenCapCheck.requested}) exceeds listing cap (${tokenCapCheck.cap}).`,
          code: 'TOKEN_CAP_EXCEEDED',
          refundStatus: authResult.deferredExactSettle ? 'not_charged' : 'not_applicable',
        },
        { status: 400 }
      );
    }
  }

  let decryptedSecret = '';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (listing.encryptedSecret || listing.secretLast4) {
    try {
      const secretVal = await decryptListingSecretForCall(listing);
      if (secretVal) {
        decryptedSecret = secretVal;
        const hName = listing.secretHeaderName || 'Authorization';
        headers[hName] =
          hName.toLowerCase() === 'authorization' && !decryptedSecret.startsWith('Bearer ')
            ? `Bearer ${decryptedSecret}`
            : decryptedSecret;
      }
    } catch {
      if (authResult.abortDeferredExact) {
        await authResult.abortDeferredExact('PROVIDER_SECRET_UNAVAILABLE');
      }
      return NextResponse.json(
        {
          error: 'Provider secret decryption unavailable on server.',
          refundStatus: authResult.deferredExactSettle ? 'not_charged' : 'manual_review',
        },
        { status: 503 }
      );
    }
  }

  const targetUrl = new URL(listing.upstreamUrl);
  const incomingUrl = new URL(req.url);
  incomingUrl.searchParams.forEach((value, key) => {
    targetUrl.searchParams.set(key, value);
  });

  const start = Date.now();
  let callRecorded = false;
  try {
    if (req.method === 'POST') {
      headers['Content-Type'] = req.headers.get('content-type') || 'application/json';
    }

    const upstreamRes = await safeUpstreamFetch(targetUrl.toString(), {
      method: req.method,
      headers,
      body: bodyText,
      timeoutMs: listing.timeoutMs,
    });

    const latencyMs = Date.now() - start;
    const rawText = upstreamRes.text;
    const safeText = decryptedSecret
      ? redactSecretsFromString(rawText, [decryptedSecret])
      : rawText;

    if (!upstreamRes.ok) {
      await recordMarketplaceCall({
        listingId: listing.id,
        endpoint: proxyPath,
        paymentId: authResult.record.paymentId,
        success: false,
        latencyMs,
      });
      callRecorded = true;

      let refundStatus: string = 'not_charged';
      let refundTxHash: string | null = null;
      if (authResult.abortDeferredExact) {
        await authResult.abortDeferredExact(`UPSTREAM_HTTP_${upstreamRes.status}`);
      } else {
        const refund = await executeConsumerRefund(
          {
            paymentId: authResult.record.paymentId,
            payerWallet: authResult.payer,
            amountAtomic: authResult.amount,
            reason: `Upstream provider returned HTTP ${upstreamRes.status}`,
          },
          {
            getExistingRefund: pgGetRefundByPaymentId,
            saveRefund: pgSaveRefund,
          }
        );
        refundStatus = refund.status;
        refundTxHash = refund.transactionHash;
      }

      return NextResponse.json(
        {
          error: `Upstream provider returned HTTP ${upstreamRes.status}`,
          refundStatus,
          refundTransactionHash: refundTxHash,
        },
        { status: 502 }
      );
    }

    // Upstream succeeded (2xx) -> settle deferred exact payment if applicable
    let finalSettlementId = authResult.settlementId;
    let finalTxHash = authResult.transactionHash || null;
    if (authResult.deferredExactSettle) {
      const settled = await authResult.deferredExactSettle();
      if (!settled.settled) {
        return NextResponse.json(
          { error: settled.error || 'Gateway settlement failed after upstream response.', code: 'GATEWAY_SETTLEMENT_FAILED' },
          { status: 402 }
        );
      }
      finalSettlementId = settled.settlementId || finalSettlementId;
      finalTxHash = settled.transactionHash || null;
    }

    // Record marketplace call & initial payout ledger row first, then execute idempotent net payout
    const split = computeFeeSplitAtomic(authResult.amount);
    await recordMarketplaceCall({
      listingId: listing.id,
      endpoint: proxyPath,
      paymentId: authResult.record.paymentId,
      success: true,
      latencyMs,
      consumerWallet: authResult.payer,
      settlementId: finalSettlementId,
      transactionHash: finalTxHash,
    });
    callRecorded = true;

    const payout = await executeProviderPayout(
      {
        paymentId: authResult.record.paymentId,
        providerWallet: listing.providerWallet,
        settledAtomic: authResult.amount,
      },
      {
        getExistingPayout: pgGetPayoutByPaymentId,
        savePayout: pgUpdateOrSavePayoutState,
        getDailyPaidUsdc: pgGetDailyPaidUsdc,
      }
    );

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(safeText);
    } catch {
      parsedBody = { raw: safeText };
    }

    return NextResponse.json(
      {
        data: parsedBody,
        _marketplace: {
          listingId: listing.id,
          providerWallet: listing.providerWallet,
          platformFeePercent: MARKETPLACE_PLATFORM_FEE_PERCENT,
          platformFeeAtomic: split.feeAtomic,
          providerNetAtomic: split.netAtomic,
          payoutStatus: payout.status,
          latencyMs,
        },
        _payment: {
          settlementId: finalSettlementId,
          payer: authResult.payer,
          amount: authResult.amount,
          network: authResult.network,
          timestamp: new Date().toISOString(),
        },
      },
      {
        headers: {
          'X-Payment-Settlement': finalSettlementId,
          'X-Payment-Payer': authResult.payer,
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err: any) {
    const latencyMs = Date.now() - start;
    if (!callRecorded) {
      await recordMarketplaceCall({
        listingId: listing.id,
        endpoint: proxyPath,
        paymentId: authResult.record.paymentId,
        success: false,
        latencyMs,
      });
    }

    const safeErr = decryptedSecret
      ? redactSecretsFromString(err?.message || 'Upstream request failed', [decryptedSecret])
      : err?.message || 'Upstream request failed';

    let refundStatus: string = 'not_charged';
    let refundTxHash: string | null = null;
    if (authResult.abortDeferredExact) {
      await authResult.abortDeferredExact(`UPSTREAM_EXCEPTION: ${safeErr}`);
    } else {
      const refund = await executeConsumerRefund(
        {
          paymentId: authResult.record.paymentId,
          payerWallet: authResult.payer,
          amountAtomic: authResult.amount,
          reason: safeErr,
        },
        {
          getExistingRefund: pgGetRefundByPaymentId,
          saveRefund: pgSaveRefund,
        }
      );
      refundStatus = refund.status;
      refundTxHash = refund.transactionHash;
    }

    return NextResponse.json(
      {
        error: safeErr,
        refundStatus,
        refundTransactionHash: refundTxHash,
      },
      { status: 502 }
    );
  }
}

export async function GET(
  req: NextRequest,
  context: { params: { providerId: string; endpoint: string } }
) {
  return handleProxy(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: { providerId: string; endpoint: string } }
) {
  return handleProxy(req, context);
}
