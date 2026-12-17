import { NextRequest, NextResponse } from 'next/server';
import { isFreeCallsEnabled } from '@/lib/freeCallsConfig';
import { issueFreeCallNonce } from '@/lib/freeCalls';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!isFreeCallsEnabled()) {
    return NextResponse.json(
      { error: 'Free newcomer calls are disabled by the operator.', code: 'FREE_CALLS_DISABLED' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const wallet = (searchParams.get('wallet') || '').trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(wallet)) {
    return NextResponse.json({ error: 'Valid 0x wallet address is required.' }, { status: 400 });
  }

  try {
    const issued = await issueFreeCallNonce(wallet);
    return NextResponse.json(issued);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Unable to issue free-call nonce.' },
      { status: 503 }
    );
  }
}
