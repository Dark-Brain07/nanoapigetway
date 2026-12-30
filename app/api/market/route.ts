import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse, handlePaidUpstreamFailure } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const ids = (searchParams.get('ids') || 'bitcoin,ethereum,usd-coin').trim();

  if (!ids || ids.length > 200) {
    return NextResponse.json({ error: 'Valid comma-separated CoinGecko ids required' }, { status: 400 });
  }

  const authResult = await protectWithX402(req, '/api/market');
  if (!authResult.success) return authResult.response;

  try {
    const { data, cached } = await getOrSetCache(`market:${ids}`, 45, async () => {
      const headers: Record<string, string> = { Accept: 'application/json' };
      const cgKey = process.env.COINGECKO_API_KEY?.trim();
      if (cgKey) {
        headers['x-cg-demo-api-key'] = cgKey;
      }

      const res = await fetch(
        `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(ids)}&price_change_percentage=24h`,
        {
          headers,
          signal: AbortSignal.timeout(6000),
          cache: 'no-store',
        }
      );

      if (!res.ok) {
        throw new Error(`CoinGecko API returned HTTP ${res.status}`);
      }

      const list = await res.json();
      return {
        currency: 'usd',
        count: Array.isArray(list) ? list.length : 0,
        markets: Array.isArray(list)
          ? list.map((c: any) => ({
              id: c.id,
              symbol: c.symbol,
              name: c.name,
              currentPriceUsd: c.current_price,
              marketCapUsd: c.market_cap,
              totalVolume24h: c.total_volume,
              priceChange24hPct: c.price_change_percentage_24h,
              high24h: c.high_24h,
              low24h: c.low_24h,
            }))
          : [],
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch market data', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
