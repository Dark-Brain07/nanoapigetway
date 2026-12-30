import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse, handlePaidUpstreamFailure } from '@/lib/apiHelpers';
import { normalizeChainAlias } from '@/lib/requestValidation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const chain = normalizeChainAlias(searchParams.get('chain') || 'base');
  const pair = (searchParams.get('pair') || '0xd0b53D9277642d899DF5C87A3966A349A798F224').trim();

  if (
    !/^[a-z0-9-]+$/.test(chain) ||
    (!/^0x[a-fA-F0-9]{40}$/.test(pair) && !/^[1-9A-HJ-NP-Za-km-z]{32,64}$/.test(pair))
  ) {
    return NextResponse.json(
      { error: 'Invalid chain or DEX pair address (must be 0x... EVM pair or Solana pair address).' },
      { status: 400 }
    );
  }

  const authResult = await protectWithX402(req, '/api/dex-pair');
  if (!authResult.success) return authResult.response;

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
    return handlePaidUpstreamFailure(authResult, err?.message || 'Failed to fetch DexScreener pair data', 502);
  }
}
