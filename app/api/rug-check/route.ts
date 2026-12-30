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

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const chain = normalizeChainAlias(searchParams.get('chain') || 'base');
  const address = (searchParams.get('address') || '').trim();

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

  if (!(await canConsumeQuotaPersisted('goplus', 10))) {
    return NextResponse.json(
      { error: 'Daily GoPlus Security free-tier compute unit quota exhausted.', code: 'QUOTA_EXHAUSTED' },
      { status: 503 }
    );
  }

  const authResult = await protectWithX402(req, '/api/rug-check');
  if (!authResult.success) return authResult.response;

  try {
    const { data, cached } = await getOrSetCache(`rug-check:${chainId}:${address.toLowerCase()}`, 45, async () => {
      await consumeQuotaPersisted('goplus', 10);
      const headers: Record<string, string> = { Accept: 'application/json' };
      const gpKey = process.env.GOPLUS_APP_KEY?.trim();
      if (gpKey) headers['X-API-KEY'] = gpKey;

      const res = await fetch(
        `https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${address.toLowerCase()}`,
        { headers, signal: AbortSignal.timeout(6000), cache: 'no-store' }
      );
      if (!res.ok) {
        throw new Error(`GoPlus Security API returned HTTP ${res.status}`);
      }

      const json = await res.json();
      const info = json?.result?.[address.toLowerCase()];
      if (!info) {
        throw new Error('Token not indexed by GoPlus Security on this chain');
      }

      const isHoneypot = info.is_honeypot === '1';
      const buyTaxPct = Number(((info.buy_tax ? Number(info.buy_tax) * 100 : 0)).toFixed(2));
      const sellTaxPct = Number(((info.sell_tax ? Number(info.sell_tax) * 100 : 0)).toFixed(2));
      const isMintable = info.is_mintable === '1';
      const hiddenOwner = info.hidden_owner === '1';
      const selfdestruct = info.selfdestruct === '1';
      const isProxy = info.is_proxy === '1';
      const isOpenSource = info.is_open_source === '1';

      const reasons: string[] = [];
      let verdict: 'SAFE' | 'CAUTION' | 'DO NOT BUY' = 'SAFE';

      if (isHoneypot || selfdestruct || sellTaxPct > 25) {
        verdict = 'DO NOT BUY';
        if (isHoneypot) reasons.push('Honeypot detected');
        if (selfdestruct) reasons.push('Self-destruct function present');
        if (sellTaxPct > 25) reasons.push(`Extreme sell tax (${sellTaxPct}%)`);
      } else if (isMintable || hiddenOwner || isProxy || !isOpenSource || sellTaxPct > 5 || buyTaxPct > 5) {
        verdict = 'CAUTION';
        if (isMintable) reasons.push('Token is mintable');
        if (hiddenOwner) reasons.push('Hidden owner detected');
        if (isProxy) reasons.push('Upgradeable proxy contract');
        if (!isOpenSource) reasons.push('Contract source code not verified');
        if (sellTaxPct > 5) reasons.push(`Elevated sell tax (${sellTaxPct}%)`);
        if (buyTaxPct > 5) reasons.push(`Elevated buy tax (${buyTaxPct}%)`);
      } else {
        reasons.push('No critical honeypot, high-tax, or hidden-owner flags detected');
      }

      return {
        chain,
        chainId,
        address,
        verdict,
        reasons,
        flags: {
          isHoneypot,
          buyTaxPct,
          sellTaxPct,
          isMintable,
          hiddenOwner,
          selfdestruct,
          isProxy,
          isOpenSource,
        },
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to run GoPlus rug check', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
