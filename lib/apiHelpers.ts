import { NextResponse } from 'next/server';
import { X402VerificationSuccess } from './x402Server';
import { executeConsumerRefund } from './payoutService';
import { pgGetRefundByPaymentId, pgSaveRefund } from './postgres';

export async function buildPaidResponse(
  payload: Record<string, unknown>,
  authResult: X402VerificationSuccess,
  cached = false
) {
  if (authResult.commitFreeCall) {
    await authResult.commitFreeCall();
  }

  return NextResponse.json(
    {
      ...payload,
      _cached: cached,
      _payment: {
        settlementId: authResult.settlementId,
        payer: authResult.payer,
        amount: authResult.amount,
        network: authResult.network,
        scheme: authResult.scheme || 'exact',
        freeCreditUsed: Boolean(authResult.isFreeCall),
        timestamp: new Date().toISOString(),
      },
    },
    {
      headers: {
        'X-Payment-Settlement': authResult.settlementId,
        'X-Payment-Payer': authResult.payer,
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      },
    }
  );
}

/**
 * Handles post-payment upstream failures honestly:
 * - If deferred exact settlement was used, aborts without charging.
 * - If direct-arc already settled on-chain, queues/executes an idempotent refund in public.refunds.
 */
export async function handlePaidUpstreamFailure(
  authResult: X402VerificationSuccess,
  errorMessage: string,
  statusCode = 502
) {
  if (authResult.deferredExactSettle && authResult.abortDeferredExact) {
    await authResult.abortDeferredExact(errorMessage);
    return NextResponse.json(
      {
        error: errorMessage,
        code: 'UPSTREAM_ERROR',
        refundStatus: 'not_charged',
      },
      { status: statusCode }
    );
  }

  if (authResult.scheme === 'direct-arc' && authResult.record?.paymentId) {
    const refund = await executeConsumerRefund(
      {
        paymentId: authResult.record.paymentId,
        payerWallet: authResult.payer,
        amountAtomic: authResult.amount,
        reason: errorMessage,
      },
      {
        getExistingRefund: pgGetRefundByPaymentId,
        saveRefund: pgSaveRefund,
      }
    );

    return NextResponse.json(
      {
        error: errorMessage,
        code: 'UPSTREAM_ERROR',
        refundStatus: refund.status,
        refundPaymentId: refund.paymentId,
        refundTxHash: refund.transactionHash,
      },
      { status: statusCode }
    );
  }

  return NextResponse.json(
    {
      error: errorMessage,
      code: 'UPSTREAM_ERROR',
      refundStatus: authResult.isFreeCall ? 'not_charged' : 'manual_review',
    },
    { status: statusCode }
  );
}
