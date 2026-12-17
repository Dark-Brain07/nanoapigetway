export const MARKETPLACE_PLATFORM_FEE_PERCENT = 10;
export const MARKETPLACE_REQUIRE_APPROVAL = process.env.MARKETPLACE_REQUIRE_APPROVAL !== 'false';
export const MIN_LISTING_PRICE_USDC = 0.001;
export const MAX_LISTING_PRICE_USDC = 0.05;
export const DEFAULT_LISTING_TIMEOUT_MS = 8000;
export const MAX_LISTING_TIMEOUT_MS = 15000;
export const MAX_PAYOUT_PER_TX_USDC = Number(process.env.MAX_PAYOUT_PER_TX_USDC || '5');
export const MAX_PAYOUT_DAILY_USDC = Number(process.env.MAX_PAYOUT_DAILY_USDC || '25');
export const MAX_PAYOUT_ATTEMPTS = 3;
export const DEFAULT_LLM_MAX_TOKENS = 4096;

export const MARKETPLACE_CATEGORIES = [
  'AI & Compute',
  'Market & DeFi',
  'On-Chain',
  'News & Info',
  'Developer Tools',
] as const;

export type MarketplaceCategory = (typeof MARKETPLACE_CATEGORIES)[number];

/**
 * Validates that an upstream URL is a safe public HTTP(S) URL (SSRF protection).
 */
export function validateUpstreamUrl(rawUrl: string): { valid: boolean; error?: string; url?: URL } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, error: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Only http:// or https:// URLs are allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { valid: false, error: 'Private or local hostnames are blocked for SSRF protection.' };
  }

  // Block private IPv4 ranges (10.x, 127.x, 169.254.x, 172.16-31.x, 192.168.x)
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return { valid: false, error: 'Private IPv4 addresses are blocked for SSRF protection.' };
    }
  }

  return { valid: true, url: parsed };
}

export function usdcToAtomic(priceUsdc: number): string {
  return Math.round(priceUsdc * 1_000_000).toString();
}
