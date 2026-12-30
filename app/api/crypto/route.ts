import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse, handlePaidUpstreamFailure } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

const BINANCE_FALLBACK_MAP: Record<string, string> = {
  bitcoin: 'BTCUSDT',
  ethereum: 'ETHUSDT',
  solana: 'SOLUSDT',
  'usd-coin': 'USDCUSDT',
};

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const ids = (searchParams.get('ids') || 'bitcoin,ethereum,usd-coin').trim().toLowerCase();
  if (!/^[a-z0-9,-]{1,120}$/.test(ids)) {
    return NextResponse.json(
      { error: 'Invalid ids parameter. Expected comma-separated CoinGecko IDs (e.g. bitcoin,ethereum).' },
      { status: 400 }
    );
  }

  const authResult = await protectWithX402(req, '/api/crypto');
  if (!authResult.success) {
    return authResult.response;
  }

  try {
    const { data, cached } = await getOrSetCache(`crypto:${ids}`, 45, async () => {
      const headers: Record<string, string> = { Accept: 'application/json' };
      const cgKey = process.env.COINGECKO_API_KEY?.trim();
      if (cgKey) headers['x-cg-demo-api-key'] = cgKey;

      const res = await fetch(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=usd&include_24hr_change=true`,
        { headers, signal: AbortSignal.timeout(5000), cache: 'no-store' }
      );

      if (res.ok) {
        return await res.json();
      }

      // Fallback to Binance 24hr ticker when CoinGecko rate-limits
      const list = ids.split(',').map((s) => s.trim()).filter(Boolean);
      const out: Record<string, { usd: number; usd_24h_change: number }> = {};
      await Promise.all(
        list.map(async (id) => {
          if (id === 'usd-coin') {
            out[id] = { usd: 1.0, usd_24h_change: 0 };
            return;
          }
          const sym = BINANCE_FALLBACK_MAP[id];
          if (!sym) return;
          const bRes = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${sym}`, {
            signal: AbortSignal.timeout(4000),
            cache: 'no-store',
          });
          if (bRes.ok) {
            const bj = await bRes.json();
            out[id] = {
              usd: parseFloat(bj.lastPrice),
              usd_24h_change: parseFloat(bj.priceChangePercent),
            };
          }
        })
      );
      if (Object.keys(out).length > 0) return out;
      throw new Error(`CoinGecko API returned HTTP ${res.status}`);
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (error: any) {
    console.error('[Crypto API] Error fetching crypto prices:', error);
    return handlePaidUpstreamFailure(
      authResult,
      error.message || 'Failed to fetch cryptocurrency price feed',
      502
    );
  }
}
