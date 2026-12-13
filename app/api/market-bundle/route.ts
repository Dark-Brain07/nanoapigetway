import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function fetchSpotPrice(symbol: string) {
  try {
    const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${symbol}`, {
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });
    if (res.ok) {
      const j = await res.json();
      return {
        exchange: 'Binance Spot',
        symbol,
        priceUsd: j.lastPrice ? Number(j.lastPrice) : null,
        high24h: j.highPrice ? Number(j.highPrice) : null,
        low24h: j.lowPrice ? Number(j.lowPrice) : null,
        volume24hQuote: j.quoteVolume ? Number(j.quoteVolume) : null,
        priceChange24hPct: j.priceChangePercent ? Number(j.priceChangePercent) : null,
      };
    }
  } catch {
    // Non-fatal fallback
  }
  return null;
}

async function fetchFunding(symbol: string) {
  try {
    const [premRes, oiRes] = await Promise.all([
      fetch(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${symbol}`, {
        signal: AbortSignal.timeout(4500),
        cache: 'no-store',
      }),
      fetch(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${symbol}`, {
        signal: AbortSignal.timeout(4500),
        cache: 'no-store',
      }),
    ]);
    if (premRes.ok && oiRes.ok) {
      const prem = await premRes.json();
      const oi = await oiRes.json();
      const rate = Number(prem.lastFundingRate || 0);
      return {
        exchange: 'Binance Futures',
        markPrice: prem.markPrice ? Number(prem.markPrice) : null,
        fundingRate: rate,
        fundingRatePct: Number((rate * 100).toFixed(6)),
        nextFundingTime: prem.nextFundingTime ? new Date(Number(prem.nextFundingTime)).toISOString() : null,
        openInterest: oi.openInterest ? Number(oi.openInterest) : null,
      };
    }
  } catch {
    // Fall through to Bybit
  }

  try {
    const bybitRes = await fetch(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${symbol}`, {
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });
    if (bybitRes.ok) {
      const json = await bybitRes.json();
      const item = json?.result?.list?.[0];
      if (item) {
        const rate = Number(item.fundingRate || 0);
        return {
          exchange: 'Bybit Linear',
          markPrice: item.markPrice ? Number(item.markPrice) : null,
          fundingRate: rate,
          fundingRatePct: Number((rate * 100).toFixed(6)),
          nextFundingTime: item.nextFundingTime ? new Date(Number(item.nextFundingTime)).toISOString() : null,
          openInterest: item.openInterest ? Number(item.openInterest) : null,
        };
      }
    }
  } catch {
    // Non-fatal
  }

  return null;
}

async function fetchFearGreed() {
  try {
    const res = await fetch('https://api.alternative.me/fng/?limit=2', {
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    const cur = json?.data?.[0];
    const prev = json?.data?.[1];
    if (!cur) return null;
    const value = Number(cur.value);
    const previousValue = prev ? Number(prev.value) : null;
    return {
      value,
      classification: String(cur.value_classification || 'Unknown'),
      previousValue,
      delta: previousValue !== null ? value - previousValue : null,
      timestamp: new Date(Number(cur.timestamp) * 1000).toISOString(),
    };
  } catch {
    return null;
  }
}

async function fetchTopTrending() {
  try {
    const res = await fetch('https://api.dexscreener.com/token-boosts/top/v1', {
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const items = await res.json();
    if (!Array.isArray(items)) return [];
    return items.slice(0, 5).map((item: any) => ({
      chain: item.chainId || null,
      tokenAddress: item.tokenAddress || null,
      url: item.url || null,
      boostAmount: typeof item.totalAmount === 'number' ? item.totalAmount : null,
    }));
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  const authResult = await protectWithX402(req, '/api/market-bundle');
  if (!authResult.success) return authResult.response;

  const { searchParams } = new URL(req.url);
  let symbol = (searchParams.get('symbol') || 'BTCUSDT').trim().toUpperCase();
  if (!symbol.endsWith('USDT') && !symbol.endsWith('USD')) {
    symbol = `${symbol}USDT`;
  }
  if (!/^[A-Z0-9]{4,16}$/.test(symbol)) {
    return NextResponse.json(
      { error: 'Valid symbol is required (e.g. BTCUSDT, ETHUSDT, SOLUSDT).' },
      { status: 400 }
    );
  }

  try {
    const { data, cached } = await getOrSetCache(`market-bundle:${symbol}`, 45, async () => {
      const [price, funding, fearGreed, trending] = await Promise.all([
        fetchSpotPrice(symbol),
        fetchFunding(symbol),
        fetchFearGreed(),
        fetchTopTrending(),
      ]);

      const sourcesUsed: string[] = [];
      if (price) sourcesUsed.push(price.exchange);
      if (funding) sourcesUsed.push(funding.exchange);
      if (fearGreed) sourcesUsed.push('alternative.me Fear & Greed');
      if (trending.length > 0) sourcesUsed.push('DexScreener Trending');

      if (sourcesUsed.length === 0) {
        throw new Error('All market bundle upstream feeds are currently unreachable.');
      }

      return {
        symbol,
        price,
        funding,
        liquidations: {
          available: false,
          reason: 'No free unauthenticated 24h liquidation feed available; use funding rate and open interest for positioning pressure.',
        },
        fearGreed,
        trending,
        sources: sourcesUsed,
        bundleSavingsNote: 'Combines spot price, perpetual funding/OI, Fear & Greed, and trending feed in one $0.005 call.',
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to build market bundle', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
