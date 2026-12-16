import { NextRequest, NextResponse } from 'next/server';
import { decryptListingSecretForCall, findListingByProxy, recordMarketplaceCall } from '@/lib/marketplaceDb';
import { protectWithX402 } from '@/lib/x402Server';
import { redactSecretsFromString } from '@/lib/secretCrypto';
import { MARKETPLACE_PLATFORM_FEE_PERCENT } from '@/lib/marketplaceConfig';
import { checkRateLimit } from '@/lib/rateLimit';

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

  const rl = checkRateLimit(`listing:${listing.id}`, listing.rateLimitPerMin, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Provider listing rate limit exceeded. Please retry shortly.', code: 'RATE_LIMITED' },
      { status: 429 }
    );
  }

  const proxyPath = `/api/marketplace/${providerId}/${endpoint}`;
  const authResult = await protectWithX402(req, proxyPath, {
    pricing: {
      priceUsd: `$${listing.priceUsdc}`,
      atomicAmount: listing.atomicAmount,
      description: listing.description,
    },
    payTo: listing.providerWallet,
  });

  if (!authResult.success) {
    return authResult.response;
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
      return NextResponse.json(
        { error: 'Provider secret decryption unavailable on server.' },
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
  try {
    let bodyText: string | undefined;
    if (req.method === 'POST') {
      bodyText = await req.text();
      headers['Content-Type'] = req.headers.get('content-type') || 'application/json';
    }

    const upstreamRes = await fetch(targetUrl.toString(), {
      method: req.method,
      headers,
      body: bodyText,
      signal: AbortSignal.timeout(listing.timeoutMs),
      cache: 'no-store',
    });

    const latencyMs = Date.now() - start;
    const rawText = await upstreamRes.text();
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
      return NextResponse.json(
        { error: `Upstream provider returned HTTP ${upstreamRes.status}` },
        { status: 502 }
      );
    }

    await recordMarketplaceCall({
      listingId: listing.id,
      endpoint: proxyPath,
      paymentId: authResult.record.paymentId,
      success: true,
      latencyMs,
      consumerWallet: authResult.payer,
      settlementId: authResult.settlementId,
      transactionHash: authResult.transactionHash,
    });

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
          latencyMs,
        },
        _payment: {
          settlementId: authResult.settlementId,
          payer: authResult.payer,
          amount: authResult.amount,
          network: authResult.network,
          timestamp: new Date().toISOString(),
        },
      },
      {
        headers: {
          'X-Payment-Settlement': authResult.settlementId,
          'X-Payment-Payer': authResult.payer,
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err: any) {
    const latencyMs = Date.now() - start;
    await recordMarketplaceCall({
      listingId: listing.id,
      endpoint: proxyPath,
      paymentId: authResult.record.paymentId,
      success: false,
      latencyMs,
    });

    const safeErr = decryptedSecret
      ? redactSecretsFromString(err?.message || 'Upstream request failed', [decryptedSecret])
      : err?.message || 'Upstream request failed';

    return NextResponse.json({ error: safeErr }, { status: 502 });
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
