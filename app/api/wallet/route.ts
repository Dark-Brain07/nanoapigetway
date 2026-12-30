import { NextRequest, NextResponse } from 'next/server';
import { createPublicClient, http, formatUnits } from 'viem';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse, handlePaidUpstreamFailure } from '@/lib/apiHelpers';
import { ARC_MAINNET, ARC_RPC_URL, ARC_USDC_CONTRACT } from '@/lib/arcConfig';
import { normalizeChainAlias } from '@/lib/requestValidation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const CHAIN_CONFIGS: Record<string, { name: string; chainId: number; rpc: string; usdc: `0x${string}`; nativeSymbol: string }> = {
  arc: {
    name: 'Arc Mainnet',
    chainId: 5042,
    rpc: ARC_RPC_URL,
    usdc: ARC_USDC_CONTRACT,
    nativeSymbol: 'USDC',
  },
  base: {
    name: 'Base',
    chainId: 8453,
    rpc: 'https://base-rpc.publicnode.com',
    usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    nativeSymbol: 'ETH',
  },
  ethereum: {
    name: 'Ethereum',
    chainId: 1,
    rpc: 'https://ethereum-rpc.publicnode.com',
    usdc: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    nativeSymbol: 'ETH',
  },
};

const ERC20_BALANCE_ABI = [
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const address = (searchParams.get('address') || '').trim();
  const rawChain = (searchParams.get('chain') || 'arc').trim();
  const chainKey = normalizeChainAlias(rawChain);

  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return NextResponse.json({ error: 'Valid 0x wallet address is required' }, { status: 400 });
  }

  const target = CHAIN_CONFIGS[chainKey];
  if (!target) {
    return NextResponse.json(
      { error: `Unsupported chain '${rawChain}'. Supported: arc, base, ethereum.` },
      { status: 400 }
    );
  }

  const authResult = await protectWithX402(req, '/api/wallet');
  if (!authResult.success) return authResult.response;

  try {
    const { data, cached } = await getOrSetCache(`wallet:${chainKey}:${address.toLowerCase()}`, 30, async () => {
      const client = createPublicClient({
        chain: chainKey === 'arc' ? ARC_MAINNET : undefined,
        transport: http(target.rpc, { timeout: 5000 }),
      });

      const [nativeRaw, usdcRaw] = await Promise.all([
        client.getBalance({ address: address as `0x${string}` }),
        client.readContract({
          address: target.usdc,
          abi: ERC20_BALANCE_ABI,
          functionName: 'balanceOf',
          args: [address as `0x${string}`],
        }),
      ]);

      return {
        address,
        chain: target.name,
        chainId: target.chainId,
        nativeSymbol: target.nativeSymbol,
        nativeBalance: formatUnits(nativeRaw, 18),
        usdcContract: target.usdc,
        usdcBalance: formatUnits(usdcRaw, 6),
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to query on-chain wallet balance', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
