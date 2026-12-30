import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse, handlePaidUpstreamFailure } from '@/lib/apiHelpers';
import { canConsumeQuotaPersisted, consumeQuotaPersisted } from '@/lib/quotaTracker';
import { normalizeChainAlias } from '@/lib/requestValidation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const CHAIN_ID_MAP: Record<string, string> = {
  ethereum: '1',
  eth: '1',
  bsc: '56',
  polygon: '137',
  arbitrum: '42161',
  base: '8453',
  avalanche: '43114',
  optimism: '10',
};

async function handleTokenIntel(req: NextRequest) {
  let chain = 'base';
  let address = '';

  if (req.method === 'POST') {
    const body = await req.json().catch(() => ({}));
    chain = normalizeChainAlias(String(body.chain || 'base'));
    address = String(body.address || '').trim();
  } else {
    const { searchParams } = new URL(req.url);
    chain = normalizeChainAlias(searchParams.get('chain') || 'base');
    address = (searchParams.get('address') || '').trim();
  }

  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return NextResponse.json(
      { error: 'Valid 0x token contract address is required.' },
      { status: 400 }
    );
  }

  const chainId = CHAIN_ID_MAP[chain] || (/^\d+$/.test(chain) ? chain : '');
  if (!chainId) {
    return NextResponse.json(
      { error: `Unsupported chain '${chain}'. Supported: ethereum, base, arbitrum, polygon, bsc, optimism, avalanche.` },
      { status: 400 }
    );
  }

  if (!(await canConsumeQuotaPersisted('goplus', 15))) {
    return NextResponse.json(
      {
        error: 'Daily GoPlus Security free-tier compute unit quota exhausted. Try again tomorrow.',
        code: 'QUOTA_EXHAUSTED',
      },
      { status: 503 }
    );
  }

  const authResult = await protectWithX402(req, '/api/token-intel');
  if (!authResult.success) return authResult.response;

  try {
    const cacheKey = `token-intel:${chainId}:${address.toLowerCase()}`;
    const { data, cached } = await getOrSetCache(cacheKey, 45, async () => {
      const missingGroups: Array<{ group: string; reason: string }> = [];

      // 1. DexScreener (price, liquidity, volume, buys/sells)
      let marketGroup: Record<string, unknown> | null = null;
      try {
        const dexRes = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`, {
          signal: AbortSignal.timeout(6000),
          cache: 'no-store',
        });
        if (!dexRes.ok) {
          missingGroups.push({ group: 'market_and_liquidity', reason: `DexScreener HTTP ${dexRes.status}` });
        } else {
          const dexJson = await dexRes.json();
          const pairs = Array.isArray(dexJson.pairs) ? dexJson.pairs : [];
          const top = pairs[0];
          if (!top) {
            missingGroups.push({ group: 'market_and_liquidity', reason: 'No active DEX pairs found on DexScreener' });
          } else {
            marketGroup = {
              chainId: top.chainId,
              dexId: top.dexId,
              pairAddress: top.pairAddress,
              symbol: top.baseToken?.symbol || null,
              name: top.baseToken?.name || null,
              priceUsd: top.priceUsd ? Number(top.priceUsd) : null,
              priceChange24h: top.priceChange?.h24 ?? null,
              liquidityUsd: top.liquidity?.usd ?? null,
              volume24h: top.volume?.h24 ?? null,
              fdv: top.fdv ?? null,
              txns24h: top.txns?.h24 ?? null,
            };
          }
        }
      } catch (err: any) {
        missingGroups.push({ group: 'market_and_liquidity', reason: err?.message || 'DexScreener unreachable' });
      }

      // 2. GoPlus Token Security (holders, LP lock, honeypot, taxes, mintable, proxy)
      let securityGroup: Record<string, unknown> | null = null;
      let holdersGroup: Record<string, unknown> | null = null;
      let riskScore: number | null = null;
      const riskFactors: Array<{ flag: string; delta: number; value: unknown }> = [];

      try {
        await consumeQuotaPersisted('goplus', 15);
        const gpHeaders: Record<string, string> = { Accept: 'application/json' };
        const gpKey = process.env.GOPLUS_APP_KEY?.trim();
        if (gpKey) gpHeaders['X-API-KEY'] = gpKey;

        const gpRes = await fetch(
          `https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${address.toLowerCase()}`,
          { headers: gpHeaders, signal: AbortSignal.timeout(6000), cache: 'no-store' }
        );
        if (!gpRes.ok) {
          missingGroups.push({ group: 'security_and_holders', reason: `GoPlus HTTP ${gpRes.status}` });
        } else {
          const gpJson = await gpRes.json();
          const info = gpJson?.result?.[address.toLowerCase()];
          if (!info) {
            missingGroups.push({ group: 'security_and_holders', reason: 'Token not indexed by GoPlus on this chain' });
          } else {
            const isHoneypot = info.is_honeypot === '1';
            const buyTaxPct = info.buy_tax ? Number(info.buy_tax) * 100 : 0;
            const sellTaxPct = info.sell_tax ? Number(info.sell_tax) * 100 : 0;
            const isMintable = info.is_mintable === '1';
            const isProxy = info.is_proxy === '1';
            const ownerAddress = info.owner_address || '';
            const ownerRenounced =
              ownerAddress === '' ||
              ownerAddress === '0x0000000000000000000000000000000000000000' ||
              ownerAddress === '0x000000000000000000000000000000000000dead';

            const topHolders = Array.isArray(info.holders) ? info.holders.slice(0, 10) : [];
            const top10SharePct =
              Math.round(
                topHolders.reduce((sum: number, h: any) => sum + Number(h.percent || 0) * 100, 0) * 100
              ) / 100;

            const lpHolders = Array.isArray(info.lp_holders) ? info.lp_holders : [];
            const lpLocked = lpHolders.some((lp: any) => lp.is_locked === 1 || lp.is_locked === '1');

            holdersGroup = {
              holderCount: info.holder_count ? Number(info.holder_count) : null,
              top10HoldersSharePct: topHolders.length > 0 ? top10SharePct : null,
              lpLocked,
            };

            securityGroup = {
              isHoneypot,
              buyTaxPct: Number(buyTaxPct.toFixed(2)),
              sellTaxPct: Number(sellTaxPct.toFixed(2)),
              isMintable,
              ownerRenounced,
              isProxy,
              isOpenSource: info.is_open_source === '1',
            };

            // Documented deterministic risk score (0-100, higher = safer)
            let score = 100;
            if (isHoneypot) {
              score = 0;
              riskFactors.push({ flag: 'is_honeypot', delta: -100, value: true });
            } else {
              if (sellTaxPct > 10) {
                score -= 40;
                riskFactors.push({ flag: 'sell_tax_gt_10pct', delta: -40, value: `${sellTaxPct.toFixed(2)}%` });
              }
              if (buyTaxPct > 10) {
                score -= 20;
                riskFactors.push({ flag: 'buy_tax_gt_10pct', delta: -20, value: `${buyTaxPct.toFixed(2)}%` });
              }
              if (isMintable && !ownerRenounced) {
                score -= 25;
                riskFactors.push({ flag: 'mintable_unrenounced', delta: -25, value: true });
              }
              if (isProxy) {
                score -= 10;
                riskFactors.push({ flag: 'is_proxy', delta: -10, value: true });
              }
              if (topHolders.length > 0 && top10SharePct > 50) {
                score -= 15;
                riskFactors.push({ flag: 'top10_holders_gt_50pct', delta: -15, value: `${top10SharePct}%` });
              }
            }
            riskScore = Math.max(0, score);
          }
        }
      } catch (err: any) {
        missingGroups.push({ group: 'security_and_holders', reason: err?.message || 'GoPlus unreachable' });
      }

      if (!marketGroup && !securityGroup) {
        throw new Error(`All upstreams failed: ${missingGroups.map((m) => `${m.group}: ${m.reason}`).join('; ')}`);
      }

      return {
        chain,
        chainId,
        address,
        market: marketGroup,
        liquidity: marketGroup
          ? {
              liquidityUsd: marketGroup.liquidityUsd,
              lpLocked: holdersGroup?.lpLocked ?? null,
            }
          : null,
        holders: holdersGroup,
        securityFlags: securityGroup,
        riskScore: riskScore !== null ? { score: riskScore, max: 100, factors: riskFactors } : null,
        missingGroups,
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to build Token Intel Bundle', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}

export async function POST(req: NextRequest) {
  return handleTokenIntel(req);
}

export async function GET(req: NextRequest) {
  return handleTokenIntel(req);
}
