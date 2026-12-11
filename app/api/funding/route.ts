import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const authResult = await protectWithX402(req, '/api/funding');
  if (!authResult.success) return authResult.response;

  const { searchParams } = new URL(req.url);
  let symbol = (searchParams.get('symbol') || 'BTCUSDT').trim().toUpperCase();
  if (!symbol.endsWith('USDT') && !symbol.endsWith('USD')) {
    symbol = `${symbol}USDT`;
  }

  if (!/^[A-Z0-9]{4,16}$/.test(symbol)) {
    return NextResponse.json({ error: 'Valid futures symbol is required (e.g. BTCUSDT, ETHUSDT).' }, { status: 400 });
  }

  try {
    const { data, cached } = await getOrSetCache(`funding:${symbol}`, 45, async () => {
      // 1. Try Binance Futures public API
      try {
        const [premRes, oiRes, tickerRes] = await Promise.all([
          fetch(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${symbol}`, {
            signal: AbortSignal.timeout(4500),
            cache: 'no-store',
          }),
          fetch(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${symbol}`, {
            signal: AbortSignal.timeout(4500),
            cache: 'no-store',
          }),
          fetch(`https://fapi.binance.com/fapi/v1/ticker/24hr?symbol=${symbol}`, {
            signal: AbortSignal.timeout(4500),
            cache: 'no-store',
          }),
        ]);

        if (premRes.ok && oiRes.ok) {
          const prem = await premRes.json();
          const oi = await oiRes.json();
          const ticker = tickerRes.ok ? await tickerRes.json() : null;
          const rate = Number(prem.lastFundingRate || 0);
          return {
            symbol,
            exchange: 'Binance Futures',
            markPrice: prem.markPrice ? Number(prem.markPrice) : null,
            indexPrice: prem.indexPrice ? Number(prem.indexPrice) : null,
            fundingRate: rate,
            fundingRatePct: Number((rate * 100).toFixed(6)),
            nextFundingTime: prem.nextFundingTime ? new Date(Number(prem.nextFundingTime)).toISOString() : null,
            openInterest: oi.openInterest ? Number(oi.openInterest) : null,
            priceChange24hPct: ticker?.priceChangePercent ? Number(ticker.priceChangePercent) : null,
          };
        }
      } catch {
        // Fall through to Bybit public API
      }

      // 2. Fallback: Bybit Linear Perpetuals public API
      const bybitRes = await fetch(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${symbol}`, {
        signal: AbortSignal.timeout(5000),
        cache: 'no-store',
      });
      if (!bybitRes.ok) {
        throw new Error(`Both Binance Futures and Bybit returned HTTP ${bybitRes.status}`);
      }
      const bybitJson = await bybitRes.json();
      const item = bybitJson?.result?.list?.[0];
      if (!item) {
        throw new Error(`Futures symbol '${symbol}' not found on Binance or Bybit`);
      }

      const rate = Number(item.fundingRate || 0);
      return {
        symbol,
        exchange: 'Bybit Linear',
        markPrice: item.markPrice ? Number(item.markPrice) : null,
        indexPrice: item.indexPrice ? Number(item.indexPrice) : null,
        fundingRate: rate,
        fundingRatePct: Number((rate * 100).toFixed(6)),
        nextFundingTime: item.nextFundingTime ? new Date(Number(item.nextFundingTime)).toISOString() : null,
        openInterest: item.openInterest ? Number(item.openInterest) : null,
        priceChange24hPct: item.price24hPcnt ? Number((Number(item.price24hPcnt) * 100).toFixed(4)) : null,
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch perpetual funding rates', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
