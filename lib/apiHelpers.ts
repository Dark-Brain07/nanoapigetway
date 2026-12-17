import { NextResponse } from 'next/server';
import { X402VerificationSuccess } from './x402Server';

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
