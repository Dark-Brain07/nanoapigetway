import { NextRequest, NextResponse } from 'next/server';
import { getProviderPayouts } from '@/lib/marketplaceDb';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const providerWallet = searchParams.get('providerWallet') || '';
  if (!/^0x[0-9a-fA-F]{40}$/.test(providerWallet)) {
    return NextResponse.json({ payouts: [] });
  }
  const payouts = await getProviderPayouts(providerWallet);
  return NextResponse.json({ payouts, count: payouts.length });
}
