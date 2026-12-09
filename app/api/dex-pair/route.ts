import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const authResult = await protectWithX402(req, '/api/dex-pair');
  if (!authResult.success) return authResult.response;

  const { searchParams } = new URL(req.url);
  const chain = (searchParams.get('chain') || 'base').trim().toLowerCase();
  const pair = (searchParams.get('pair') || '0xd0b53D9277642d899DF5C87A3966A349A798F224').trim();

  if (!/^[a-z0-9-]+$/.test(chain) || !/^[a-zA-Z0-9]+$/.test(pair)) {
    return NextResponse.json({ error: 'Invalid chain or pair format' }, { status: 400 });
  }

  try {
    const { data, cached } = await getOrSetCache(`dex-pair:${chain}:${pair}`, 45, async () => {
      const res = await fetch(`https://api.dexscreener.com/latest/dex/pairs/${chain}/${pair}`, {
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`DexScreener returned HTTP ${res.status}`);
      }
      const json = await res.json();
      const top = json.pair || json.pairs?.[0];
      if (!top) {
        throw new Error(`Pair ${pair} not found on ${chain}`);
      }
      return {
        chain: top.chainId,
        dexId: top.dexId,
        pairAddress: top.pairAddress,
        baseToken: top.baseToken,
        quoteToken: top.quoteToken,
        priceUsd: top.priceUsd,
        priceNative: top.priceNative,
        liquidityUsd: top.liquidity?.usd ?? null,
        volume24h: top.volume?.h24 ?? null,
        priceChange24h: top.priceChange?.h24 ?? null,
        txns24h: top.txns?.h24 ?? null,
        url: top.url,
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch DexScreener pair data', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
