import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const authResult = await protectWithX402(req, '/api/fear-greed');
  if (!authResult.success) return authResult.response;

  try {
    const { data, cached } = await getOrSetCache('fear-greed:latest', 60, async () => {
      const res = await fetch('https://api.alternative.me/fng/?limit=1', {
        signal: AbortSignal.timeout(5000),
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`Fear & Greed upstream returned HTTP ${res.status}`);
      }
      const json = await res.json();
      const entry = json?.data?.[0];
      if (!entry) {
        throw new Error('Invalid Fear & Greed payload');
      }
      return {
        value: Number(entry.value),
        classification: entry.value_classification,
        timestamp: new Date(Number(entry.timestamp) * 1000).toISOString(),
        source: 'alternative.me',
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch Fear & Greed Index', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
