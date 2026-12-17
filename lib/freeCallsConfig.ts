/**
 * Authoritative configuration for Free Newcomer Calls (Phase 4).
 * Default: FREE_CALLS_ENABLED=false (byte-for-byte normal paid flow).
 */
export function isFreeCallsEnabled(): boolean {
  return process.env.FREE_CALLS_ENABLED === 'true';
}

export function getFreeCallsPerWallet(): number {
  const n = Number(process.env.FREE_CALLS_PER_WALLET || '10');
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10;
}

export function getFreeCallsGlobalDailyCap(): number {
  const n = Number(process.env.FREE_CALLS_GLOBAL_DAILY_CAP || '300');
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 300;
}

/**
 * Explicit allowlist: first-party low-cost endpoints ONLY.
 * NEVER eligible: marketplace provider listings, LLM/chat/research-summary/translate, or Helius endpoints.
 */
export const FREE_CALLS_ALLOWLIST: readonly string[] = [
  '/api/weather',
  '/api/crypto',
  '/api/crypto-price',
  '/api/dex-pair',
  '/api/market',
  '/api/gas',
  '/api/fx',
  '/api/fear-greed',
  '/api/time',
  '/api/country',
  '/api/rug-check',
  '/api/funding',
  '/api/trending',
];

export function isEndpointFreeEligible(endpoint: string): boolean {
  return FREE_CALLS_ALLOWLIST.includes(endpoint);
}
