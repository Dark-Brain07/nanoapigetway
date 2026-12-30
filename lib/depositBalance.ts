import { formatUnits, maxUint256, parseUnits } from 'viem';

// A failed eth_call must not look like a verified zero balance.
export function readUsdcUnits(response: { result?: unknown; error?: unknown } | null): string | undefined {
  const result = response?.result;
  if (response?.error || typeof result !== 'string' || !/^0x[0-9a-f]{64}$/i.test(result)) return;
  return BigInt(result).toString();
}

// Match the exact USDC contracts and network IDs accepted by the Gateway deposit picker.
const DEPOSIT_ASSETS = {
  Arc: [5042, '0x3600000000000000000000000000000000000000'],
  Base: [8453, '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'],
  Polygon: [137, '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359'],
  Avalanche: [43114, '0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e'],
  Arbitrum: [42161, '0xaf88d065e77c8cc2239327c5edb3a432268e5831'],
  Ethereum: [1, '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'],
} as const;

export function verifiedDepositBalances(payload: unknown): Record<string, bigint> {
  const balances: Record<string, bigint> = {};
  if (!payload || typeof payload !== 'object') return balances;

  for (const [chain, [chainId, contract]] of Object.entries(DEPOSIT_ASSETS)) {
    const entry = (payload as Record<string, unknown>)[chain];
    if (!entry || typeof entry !== 'object') continue;
    const { chainId: actualChain, usdcContract, usdcBalanceUnits: units } = entry as Record<string, unknown>;
    if (actualChain !== chainId || typeof usdcContract !== 'string' ||
      usdcContract.toLowerCase() !== contract || typeof units !== 'string' ||
      !/^\d{1,78}$/.test(units)) continue;
    const raw = BigInt(units);
    if (raw <= maxUint256) balances[chain] = raw;
  }
  return balances;
}

export const ARC_GAS_RESERVE = 2_000n;

function gasReserve(chain: string) {
  return chain === 'Arc' ? ARC_GAS_RESERVE : 0n;
}

// Use the same exact units for the form, funding guidance and Gateway call.
// parseUnits rounds excess decimal places, so validate before converting.
export function parseDepositUnits(requested: string): bigint | undefined {
  if (!/^(?:\d{1,72}(?:\.\d{0,6})?|\.\d{1,6})$/.test(requested)) return;
  const amount = parseUnits(requested, 6);
  return amount > 0n && amount <= maxUint256 ? amount : undefined;
}

// Prefer one already funded deposit network over an external swap or bridge.
// This only verifies USDC capacity, not gas or transaction readiness.
export function fundedDepositAlternative(
  balances: Readonly<Record<string, bigint | undefined>>,
  requested: string,
  selected: string
): string | undefined {
  const amount = parseDepositUnits(requested);
  if (amount === undefined) return;
  return Object.keys(DEPOSIT_ASSETS).find((chain) => {
    const balance = balances[chain];
    return chain !== selected && balance !== undefined && balance >= amount + gasReserve(chain);
  });
}

export function depositAmounts(balance: bigint | undefined, requested: string, chain: string) {
  if (balance === undefined) return {};
  const reserve = gasReserve(chain);
  const max = balance > reserve ? formatUnits(balance - reserve, 6) : undefined;
  const amount = parseDepositUnits(requested);
  if (amount === undefined) return { max };
  const gap = amount + reserve - balance;
  return { max, shortfall: gap > 0n ? formatUnits(gap, 6) : undefined };
}
