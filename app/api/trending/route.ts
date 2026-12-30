import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface DexBoostItem {
  url?: string;
  chainId?: string;
  tokenAddress?: string;
  description?: string;
  totalAmount?: number;
}

interface DexPairItem {
  chainId?: string;
  dexId?: string;
  url?: string;
  pairAddress?: string;
  baseToken?: {
    address?: string;
    name?: string;
    symbol?: string;
  };
  priceUsd?: string;
  priceChange?: {
    h1?: number;
    h24?: number;
  };
  volume?: {
    h24?: number;
  };
  liquidity?: {
    usd?: number;
  };
  fdv?: number;
  pairCreatedAt?: number;
}

function formatPairAge(pairCreatedAt?: number): string | null {
  if (!pairCreatedAt || !Number.isFinite(pairCreatedAt)) return null;
  const diffMs = Math.max(0, Date.now() - pairCreatedAt);
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const rawChain = (searchParams.get('chain') || '').trim().toLowerCase();
  const chain = rawChain === 'eth' ? 'ethereum' : rawChain === 'sol' ? 'solana' : rawChain;
  const limitRaw = Number(searchParams.get('limit') || '10');
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 20) : 10;

  if (chain && !/^[a-z0-9-]{2,20}$/.test(chain)) {
    return NextResponse.json(
      { error: 'Invalid chain parameter (e.g. solana, base, ethereum, bsc, arbitrum).' },
      { status: 400 }
    );
  }

  const authResult = await protectWithX402(req, '/api/trending');
  if (!authResult.success) return authResult.response;

  try {
    const cacheKey = `trending:${chain || 'all'}:${limit}`;
    const { data, cached } = await getOrSetCache(cacheKey, 45, async () => {
      const [topRes, latestRes] = await Promise.all([
        fetch('https://api.dexscreener.com/token-boosts/top/v1', {
          signal: AbortSignal.timeout(5000),
          cache: 'no-store',
        }),
        fetch('https://api.dexscreener.com/token-boosts/latest/v1', {
          signal: AbortSignal.timeout(5000),
          cache: 'no-store',
        }),
      ]);

      if (!topRes.ok && !latestRes.ok) {
        throw new Error(`DexScreener trending feed returned HTTP ${topRes.status}`);
      }

      const topItems: DexBoostItem[] = topRes.ok ? await topRes.json() : [];
      const latestItems: DexBoostItem[] = latestRes.ok ? await latestRes.json() : [];
      const combined = [...(Array.isArray(topItems) ? topItems : []), ...(Array.isArray(latestItems) ? latestItems : [])];

      const seen = new Set<string>();
      const filtered: DexBoostItem[] = [];
      for (const item of combined) {
        if (!item?.tokenAddress || !item?.chainId) continue;
        const itemChain = item.chainId.toLowerCase();
        if (chain && itemChain !== chain) continue;
        const key = `${itemChain}:${item.tokenAddress.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        filtered.push(item);
        if (filtered.length >= 25) break;
      }

      if (filtered.length === 0) {
        return {
          chain: chain || 'all',
          source: 'DexScreener',
          count: 0,
          pairs: [],
        };
      }

      const addresses = filtered
        .slice(0, 25)
        .map((i) => i.tokenAddress)
        .filter(Boolean)
        .join(',');

      const pairsRes = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${addresses}`, {
        signal: AbortSignal.timeout(5500),
        cache: 'no-store',
      });

      if (!pairsRes.ok) {
        throw new Error(`DexScreener pairs lookup returned HTTP ${pairsRes.status}`);
      }

      const pairsJson = await pairsRes.json();
      const rawPairs: DexPairItem[] = Array.isArray(pairsJson?.pairs) ? pairsJson.pairs : [];

      // Pick highest-liquidity pair per (chainId, baseToken.address)
      const bestByToken = new Map<string, DexPairItem>();
      for (const p of rawPairs) {
        const pChain = (p.chainId || '').toLowerCase();
        if (chain && pChain !== chain) continue;
        const tokenAddr = (p.baseToken?.address || '').toLowerCase();
        if (!tokenAddr) continue;
        const key = `${pChain}:${tokenAddr}`;
        const existing = bestByToken.get(key);
        const liq = Number(p.liquidity?.usd || 0);
        const existingLiq = Number(existing?.liquidity?.usd || 0);
        if (!existing || liq > existingLiq) {
          bestByToken.set(key, p);
        }
      }

      const pairs = filtered
        .map((boost) => {
          const key = `${(boost.chainId || '').toLowerCase()}:${(boost.tokenAddress || '').toLowerCase()}`;
          const p = bestByToken.get(key);
          if (!p) return null;
          return {
            chain: p.chainId || boost.chainId,
            symbol: p.baseToken?.symbol || null,
            name: p.baseToken?.name || null,
            tokenAddress: p.baseToken?.address || boost.tokenAddress,
            pairAddress: p.pairAddress || null,
            dex: p.dexId || null,
            priceUsd: p.priceUsd ? Number(p.priceUsd) : null,
            liquidityUsd: p.liquidity?.usd ? Number(p.liquidity.usd) : 0,
            volume24hUsd: p.volume?.h24 ? Number(p.volume.h24) : 0,
            priceChange1hPct: typeof p.priceChange?.h1 === 'number' ? p.priceChange.h1 : null,
            priceChange24hPct: typeof p.priceChange?.h24 === 'number' ? p.priceChange.h24 : null,
            fdvUsd: typeof p.fdv === 'number' ? p.fdv : null,
            pairCreatedAt: p.pairCreatedAt ? new Date(p.pairCreatedAt).toISOString() : null,
            pairAge: formatPairAge(p.pairCreatedAt),
            url: p.url || boost.url || null,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .slice(0, limit);

      return {
        chain: chain || 'all',
        source: 'DexScreener',
        count: pairs.length,
        pairs,
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch trending tokens', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
