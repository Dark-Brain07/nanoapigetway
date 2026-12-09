import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse } from '@/lib/apiHelpers';
import { ARC_RPC_URL } from '@/lib/arcConfig';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const CHAIN_RPCS: Record<string, { name: string; chainId: number; rpc: string; symbol: string }> = {
  arc: { name: 'Arc Mainnet', chainId: 5042, rpc: ARC_RPC_URL, symbol: 'USDC' },
  base: { name: 'Base', chainId: 8453, rpc: 'https://base-rpc.publicnode.com', symbol: 'ETH' },
  ethereum: { name: 'Ethereum', chainId: 1, rpc: 'https://ethereum-rpc.publicnode.com', symbol: 'ETH' },
};

export async function GET(req: NextRequest) {
  const authResult = await protectWithX402(req, '/api/gas');
  if (!authResult.success) return authResult.response;

  const { searchParams } = new URL(req.url);
  const chainKey = (searchParams.get('chain') || 'arc').trim().toLowerCase();
  const target = CHAIN_RPCS[chainKey];

  if (!target) {
    return NextResponse.json(
      { error: `Unsupported chain '${chainKey}'. Supported: arc, base, ethereum.` },
      { status: 400 }
    );
  }

  try {
    const { data, cached } = await getOrSetCache(`gas:${chainKey}`, 30, async () => {
      const res = await fetch(target.rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_gasPrice', params: [] }),
        signal: AbortSignal.timeout(5000),
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`${target.name} RPC returned HTTP ${res.status}`);
      const json = await res.json();
      if (!json?.result) throw new Error(`Invalid gasPrice response from ${target.name} RPC`);

      const wei = BigInt(json.result);
      const gwei = Number(wei) / 1e9;
      return {
        chain: target.name,
        chainId: target.chainId,
        nativeCurrency: target.symbol,
        gasPriceWei: wei.toString(),
        gasPriceGwei: Number(gwei.toFixed(6)),
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch gas price', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
