import { NextResponse } from 'next/server';
import { X402VerificationSuccess } from './x402Server';

export function buildPaidResponse(
  payload: Record<string, unknown>,
  authResult: X402VerificationSuccess,
  cached = false
) {
  return NextResponse.json(
    {
      ...payload,
      _cached: cached,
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
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      },
    }
  );
}
