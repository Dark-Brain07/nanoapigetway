import { formatUnits, parseUnits } from 'viem';

// A failed eth_call must not look like a verified zero balance.
export function readUsdcUnits(response: { result?: unknown; error?: unknown } | null): string | undefined {
  const result = response?.result;
  if (response?.error || typeof result !== 'string' || !/^0x[0-9a-f]{64}$/i.test(result)) return;
  return BigInt(result).toString();
}

export function depositAmounts(balance: bigint | undefined, requested: string, chain: string) {
  if (balance === undefined) return {};
  const reserve = chain === 'Arc' ? 2_000n : 0n;
  const max = balance > reserve ? formatUnits(balance - reserve, 6) : undefined;
  // Only compare an exact decimal USDC amount, never an implicitly rounded input.
  if (!/^\d+(?:\.\d{1,6})?$/.test(requested)) return { max };
  const gap = parseUnits(requested, 6) - balance;
  return { max, shortfall: gap > 0n ? formatUnits(gap, 6) : undefined };
}
