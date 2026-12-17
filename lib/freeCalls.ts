import crypto from 'node:crypto';
import { verifyMessage } from 'viem';
import { getPgPool, isPostgresConfigured } from './postgres';
import { checkRateLimitPersisted } from './rateLimitPg';
import { todayUtcDate } from './quotaTracker';
import {
  getFreeCallsGlobalDailyCap,
  getFreeCallsPerWallet,
  isEndpointFreeEligible,
  isFreeCallsEnabled,
} from './freeCallsConfig';

export function buildFreeCallMessage(wallet: string, nonce: string): string {
  return `NanoAPI Gateway Free Call\nWallet: ${wallet.toLowerCase()}\nNonce: ${nonce}`;
}

export async function issueFreeCallNonce(walletAddress: string): Promise<{
  nonce: string;
  message: string;
  expiresAt: string;
}> {
  if (!isPostgresConfigured()) {
    throw new Error('Database unavailable for free-call nonce issuance.');
  }
  const wallet = walletAddress.toLowerCase();
  const nonce = `fc_${crypto.randomBytes(16).toString('hex')}`;
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  const pool = getPgPool()!;
  await pool.query(
    `insert into public.wallet_free_nonces (nonce, wallet_address, expires_at)
     values ($1, $2, $3::timestamptz)`,
    [nonce, wallet, expiresAt]
  );

  return {
    nonce,
    message: buildFreeCallMessage(wallet, nonce),
    expiresAt,
  };
}

export interface FreeCallAuthResult {
  eligible: boolean;
  reason?: string;
  wallet?: string;
  nonce?: string;
  commitFreeCall?: (latencyMs?: number) => Promise<void>;
}

/**
 * Verifies free-call headers (X-Free-Call-Wallet, X-Free-Call-Nonce, X-Free-Call-Signature).
 * Fails closed (eligible: false -> falls back to normal 402) if flag is OFF, endpoint ineligible,
 * DB unavailable, signature invalid, nonce replayed/expired, wallet exhausted, or global cap hit.
 */
export async function verifyFreeCallHeaders(
  headers: Headers,
  endpoint: string
): Promise<FreeCallAuthResult> {
  if (!isFreeCallsEnabled()) {
    return { eligible: false, reason: 'FREE_CALLS_DISABLED' };
  }

  const rawWallet = (headers.get('x-free-call-wallet') || '').trim();
  const nonce = (headers.get('x-free-call-nonce') || '').trim();
  const signature = (headers.get('x-free-call-signature') || '').trim();

  if (!rawWallet || !nonce || !signature) {
    return { eligible: false, reason: 'MISSING_FREE_CALL_HEADERS' };
  }

  if (!/^0x[0-9a-fA-F]{40}$/.test(rawWallet) || !/^0x[0-9a-fA-F]+$/.test(signature)) {
    return { eligible: false, reason: 'INVALID_FREE_CALL_FORMAT' };
  }

  if (!isEndpointFreeEligible(endpoint)) {
    return { eligible: false, reason: 'ENDPOINT_NOT_FREE_ELIGIBLE' };
  }

  if (!isPostgresConfigured()) {
    return { eligible: false, reason: 'DB_UNAVAILABLE' };
  }

  const wallet = rawWallet.toLowerCase();
  const pool = getPgPool()!;

  // Per-wallet persisted rate limit on free calls (max 10/min)
  const rl = await checkRateLimitPersisted(`free_wallet:${wallet}`, 10, 60_000);
  if (!rl.allowed) {
    return { eligible: false, reason: 'FREE_CALL_RATE_LIMITED' };
  }

  // Verify personal_sign / EIP-191 ownership of wallet_address BEFORE consuming nonce
  const expectedMsg = buildFreeCallMessage(wallet, nonce);
  let validSig = false;
  try {
    validSig = await verifyMessage({
      address: wallet as `0x${string}`,
      message: expectedMsg,
      signature: signature as `0x${string}`,
    });
  } catch {
    validSig = false;
  }

  if (!validSig) {
    return { eligible: false, reason: 'INVALID_SIGNATURE' };
  }

  // Atomically consume single-use nonce (replay or expired -> 0 rows)
  const nonceRes = await pool.query(
    `update public.wallet_free_nonces
     set used_at = now()
     where nonce = $1
       and wallet_address = $2
       and used_at is null
       and expires_at > now()
     returning nonce`,
    [nonce, wallet]
  );

  if (nonceRes.rows.length === 0) {
    return { eligible: false, reason: 'NONCE_INVALID_OR_REPLAYED' };
  }

  // Ensure wallet credit row exists and check remaining > 0
  const initialCredits = getFreeCallsPerWallet();
  const creditRes = await pool.query(
    `insert into public.wallet_free_credits (wallet_address, remaining_calls)
     values ($1, $2)
     on conflict (wallet_address) do update set updated_at = now()
     returning remaining_calls`,
    [wallet, initialCredits]
  );

  if (Number(creditRes.rows[0].remaining_calls) <= 0) {
    return { eligible: false, reason: 'WALLET_FREE_CREDITS_EXHAUSTED' };
  }

  // Check global daily UTC cap
  const today = todayUtcDate();
  const globalCap = getFreeCallsGlobalDailyCap();
  const globalRes = await pool.query(
    `insert into public.free_call_daily_usage (usage_date, used_calls, daily_cap)
     values ($1::date, 0, $2)
     on conflict (usage_date) do update set daily_cap = $2
     returning used_calls, daily_cap`,
    [today, globalCap]
  );

  if (Number(globalRes.rows[0].used_calls) >= Number(globalRes.rows[0].daily_cap)) {
    return { eligible: false, reason: 'GLOBAL_DAILY_FREE_CAP_REACHED' };
  }

  let committed = false;
  return {
    eligible: true,
    wallet,
    nonce,
    commitFreeCall: async (latencyMs = 0) => {
      if (committed) return;
      committed = true;
      await pool.query(
        `update public.wallet_free_credits
         set remaining_calls = greatest(remaining_calls - 1, 0), updated_at = now()
         where wallet_address = $1 and remaining_calls > 0`,
        [wallet]
      );
      await pool.query(
        `update public.free_call_daily_usage
         set used_calls = used_calls + 1, updated_at = now()
         where usage_date = $1::date`,
        [today]
      );
      await pool.query(
        `insert into public.calls (payment_id, listing_id, endpoint, status, latency_ms)
         values ($1, null, $2, 'free_200', $3)`,
        [`free:${wallet}:${nonce}`, endpoint, Math.max(0, Math.round(latencyMs))]
      );
    },
  };
}
