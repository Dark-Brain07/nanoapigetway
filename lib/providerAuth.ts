import { verifyMessage } from 'viem';

export const PROVIDER_AUTH_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function validateHealthCheckSameOrigin(
  upstreamUrl: string,
  healthCheckUrl?: string | null
): { valid: boolean; error?: string } {
  if (!healthCheckUrl || !healthCheckUrl.trim()) {
    return { valid: true };
  }
  try {
    const up = new URL(upstreamUrl.trim());
    const hc = new URL(healthCheckUrl.trim());
    if (up.origin !== hc.origin) {
      return {
        valid: false,
        error: `Health check URL origin (${hc.origin}) must match upstream URL origin (${up.origin}).`,
      };
    }
    return { valid: true };
  } catch {
    return { valid: false, error: 'Invalid upstreamUrl or healthCheckUrl.' };
  }
}

export function buildProviderAccessMessage(
  wallet: string,
  timestamp: string | number,
  nonce: string
): string {
  return [
    'NanoAPI Provider Listings Access',
    `Wallet: ${wallet.trim().toLowerCase()}`,
    `Timestamp: ${String(timestamp).trim()}`,
    `Nonce: ${nonce.trim()}`,
  ].join('\n');
}

export async function verifyProviderListingsAuth(
  headers: Headers,
  expectedWallet: string
): Promise<{ valid: boolean; error?: string }> {
  const headerWallet = (headers.get('x-provider-wallet') || '').trim();
  const timestamp = (headers.get('x-provider-timestamp') || '').trim();
  const nonce = (headers.get('x-provider-nonce') || '').trim();
  const signature = (headers.get('x-provider-signature') || '').trim();

  if (!headerWallet || !timestamp || !nonce || !signature) {
    return { valid: false, error: 'Missing provider authentication headers.' };
  }

  if (headerWallet.toLowerCase() !== expectedWallet.trim().toLowerCase()) {
    return { valid: false, error: 'Provider wallet header does not match requested wallet.' };
  }

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > PROVIDER_AUTH_TTL_MS) {
    return { valid: false, error: 'Provider authentication signature expired.' };
  }

  if (nonce.length < 6) {
    return { valid: false, error: 'Invalid provider auth nonce.' };
  }

  try {
    const message = buildProviderAccessMessage(expectedWallet, timestamp, nonce);
    const ok = await verifyMessage({
      address: expectedWallet.trim() as `0x${string}`,
      message,
      signature: signature as `0x${string}`,
    });
    if (!ok) {
      return { valid: false, error: 'Invalid provider wallet signature.' };
    }
    return { valid: true };
  } catch {
    return { valid: false, error: 'Malformed provider wallet signature.' };
  }
}
