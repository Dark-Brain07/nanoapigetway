import { createWalletClient, http, parseAbi } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ARC_MAINNET, ARC_RPC_URL, ARC_USDC_CONTRACT } from './arcConfig';
import {
  MARKETPLACE_PLATFORM_FEE_PERCENT,
  MAX_PAYOUT_ATTEMPTS,
  MAX_PAYOUT_DAILY_USDC,
  MAX_PAYOUT_PER_TX_USDC,
} from './marketplaceConfig';

export type PayoutStatus = 'pending' | 'paid' | 'failed' | 'manual_review';
export type RefundStatus = 'pending' | 'refunded' | 'failed' | 'manual_review';

export interface FeeSplitResult {
  grossAtomic: string;
  feeAtomic: string;
  netAtomic: string;
  grossUsdc: number;
  feeUsdc: number;
  netUsdc: number;
  feePercent: number;
}

export interface PayoutRecordState {
  paymentId: string;
  providerWallet: string;
  grossAtomic: string;
  feeAtomic: string;
  netAtomic: string;
  status: PayoutStatus;
  attempts: number;
  transactionHash: string | null;
  lastError: string | null;
  nextRetryAt: string | null;
}

export interface RefundRecordState {
  paymentId: string;
  payerWallet: string;
  amountAtomic: string;
  reason: string;
  status: RefundStatus;
  attempts: number;
  transactionHash: string | null;
  lastError: string | null;
}

export interface PayoutExecutionDeps {
  hasHotWalletKey?: () => boolean;
  getDailyPaidUsdc?: () => Promise<number>;
  getExistingPayout?: (paymentId: string) => Promise<PayoutRecordState | null>;
  savePayout?: (state: PayoutRecordState) => Promise<void>;
  getExistingRefund?: (paymentId: string) => Promise<RefundRecordState | null>;
  saveRefund?: (state: RefundRecordState) => Promise<void>;
  transferUsdc?: (to: string, amountAtomic: string) => Promise<string>;
  maxPerTxUsdc?: number;
  maxDailyUsdc?: number;
  maxAttempts?: number;
}

/**
 * Exact BigInt fee split in 6-decimal atomic USDC units.
 * Provider net is always settledAmount - fee, never more.
 */
export function computeFeeSplitAtomic(
  settledAtomic: string,
  feePercent = MARKETPLACE_PLATFORM_FEE_PERCENT
): FeeSplitResult {
  const gross = BigInt(settledAtomic);
  if (gross <= 0n) {
    throw new Error('Settled amount must be positive.');
  }
  const pct = BigInt(feePercent);
  if (pct < 0n || pct > 100n) {
    throw new Error('Platform fee percent must be between 0 and 100.');
  }

  const fee = (gross * pct) / 100n;
  const net = gross - fee;

  return {
    grossAtomic: gross.toString(),
    feeAtomic: fee.toString(),
    netAtomic: net.toString(),
    grossUsdc: Number((Number(gross) / 1_000_000).toFixed(6)),
    feeUsdc: Number((Number(fee) / 1_000_000).toFixed(6)),
    netUsdc: Number((Number(net) / 1_000_000).toFixed(6)),
    feePercent,
  };
}

function defaultHasHotWalletKey(): boolean {
  const pk = (process.env.PAYOUT_HOT_WALLET_PRIVATE_KEY || '').trim();
  return /^0x[0-9a-fA-F]{64}$/.test(pk);
}

async function defaultTransferUsdc(to: string, amountAtomic: string): Promise<string> {
  const pk = (process.env.PAYOUT_HOT_WALLET_PRIVATE_KEY || '').trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(pk)) {
    throw new Error('PAYOUT_HOT_WALLET_PRIVATE_KEY is not configured.');
  }
  const account = privateKeyToAccount(pk as `0x${string}`);
  const client = createWalletClient({
    account,
    chain: ARC_MAINNET as any,
    transport: http(ARC_RPC_URL),
  });
  const hash = await client.writeContract({
    chain: ARC_MAINNET as any,
    address: ARC_USDC_CONTRACT as `0x${string}`,
    abi: parseAbi(['function transfer(address to, uint256 amount) returns (bool)']),
    functionName: 'transfer',
    args: [to as `0x${string}`, BigInt(amountAtomic)],
  });
  return hash;
}

/**
 * Idempotent provider payout execution with fail-closed hot-wallet & cap guards.
 */
export async function executeProviderPayout(
  input: {
    paymentId: string;
    providerWallet: string;
    settledAtomic: string;
  },
  deps: PayoutExecutionDeps = {}
): Promise<PayoutRecordState & { idempotentHit: boolean }> {
  const existing = deps.getExistingPayout ? await deps.getExistingPayout(input.paymentId) : null;
  if (existing && existing.status === 'paid') {
    return { ...existing, idempotentHit: true };
  }

  const split = computeFeeSplitAtomic(input.settledAtomic);
  const maxAttempts = deps.maxAttempts ?? MAX_PAYOUT_ATTEMPTS;
  const currentAttempts = existing?.attempts ?? 0;

  if (currentAttempts >= maxAttempts) {
    const deadLetter: PayoutRecordState = {
      paymentId: input.paymentId,
      providerWallet: input.providerWallet.toLowerCase(),
      grossAtomic: split.grossAtomic,
      feeAtomic: split.feeAtomic,
      netAtomic: split.netAtomic,
      status: 'failed',
      attempts: currentAttempts,
      transactionHash: existing?.transactionHash ?? null,
      lastError: existing?.lastError || `Max payout attempts (${maxAttempts}) reached`,
      nextRetryAt: null,
    };
    if (deps.savePayout) await deps.savePayout(deadLetter);
    return { ...deadLetter, idempotentHit: false };
  }

  const hasKey = deps.hasHotWalletKey ? deps.hasHotWalletKey() : defaultHasHotWalletKey();
  if (!hasKey) {
    const manual: PayoutRecordState = {
      paymentId: input.paymentId,
      providerWallet: input.providerWallet.toLowerCase(),
      grossAtomic: split.grossAtomic,
      feeAtomic: split.feeAtomic,
      netAtomic: split.netAtomic,
      status: 'manual_review',
      attempts: currentAttempts,
      transactionHash: null,
      lastError: 'PAYOUT_HOT_WALLET_PRIVATE_KEY not configured; queued for manual review.',
      nextRetryAt: null,
    };
    if (deps.savePayout) await deps.savePayout(manual);
    return { ...manual, idempotentHit: false };
  }

  const maxPerTx = deps.maxPerTxUsdc ?? MAX_PAYOUT_PER_TX_USDC;
  const maxDaily = deps.maxDailyUsdc ?? MAX_PAYOUT_DAILY_USDC;
  const dailyPaid = deps.getDailyPaidUsdc ? await deps.getDailyPaidUsdc() : 0;

  if (split.netUsdc > maxPerTx || dailyPaid + split.netUsdc > maxDaily) {
    const overCap: PayoutRecordState = {
      paymentId: input.paymentId,
      providerWallet: input.providerWallet.toLowerCase(),
      grossAtomic: split.grossAtomic,
      feeAtomic: split.feeAtomic,
      netAtomic: split.netAtomic,
      status: 'manual_review',
      attempts: currentAttempts,
      transactionHash: null,
      lastError: `Payout ($${split.netUsdc}) exceeds hot-wallet per-tx ($${maxPerTx}) or daily ($${maxDaily}) limit.`,
      nextRetryAt: null,
    };
    if (deps.savePayout) await deps.savePayout(overCap);
    return { ...overCap, idempotentHit: false };
  }

  const nextAttempt = currentAttempts + 1;
  try {
    const transfer = deps.transferUsdc ?? defaultTransferUsdc;
    const txHash = await transfer(input.providerWallet, split.netAtomic);
    const paid: PayoutRecordState = {
      paymentId: input.paymentId,
      providerWallet: input.providerWallet.toLowerCase(),
      grossAtomic: split.grossAtomic,
      feeAtomic: split.feeAtomic,
      netAtomic: split.netAtomic,
      status: 'paid',
      attempts: nextAttempt,
      transactionHash: txHash,
      lastError: null,
      nextRetryAt: null,
    };
    if (deps.savePayout) await deps.savePayout(paid);
    return { ...paid, idempotentHit: false };
  } catch (err: any) {
    const exhausted = nextAttempt >= maxAttempts;
    const backoffMs = Math.pow(2, nextAttempt) * 30_000;
    const failed: PayoutRecordState = {
      paymentId: input.paymentId,
      providerWallet: input.providerWallet.toLowerCase(),
      grossAtomic: split.grossAtomic,
      feeAtomic: split.feeAtomic,
      netAtomic: split.netAtomic,
      status: exhausted ? 'failed' : 'pending',
      attempts: nextAttempt,
      transactionHash: null,
      lastError: err?.message || 'Payout transfer failed',
      nextRetryAt: exhausted ? null : new Date(Date.now() + backoffMs).toISOString(),
    };
    if (deps.savePayout) await deps.savePayout(failed);
    return { ...failed, idempotentHit: false };
  }
}

/**
 * Idempotent consumer refund execution (used for direct-arc on-chain payments if upstream fails 502/503).
 */
export async function executeConsumerRefund(
  input: {
    paymentId: string;
    payerWallet: string;
    amountAtomic: string;
    reason: string;
  },
  deps: PayoutExecutionDeps = {}
): Promise<RefundRecordState & { idempotentHit: boolean }> {
  const existing = deps.getExistingRefund ? await deps.getExistingRefund(input.paymentId) : null;
  if (existing && existing.status === 'refunded') {
    return { ...existing, idempotentHit: true };
  }

  const amountUsdc = Number(input.amountAtomic) / 1_000_000;
  const maxPerTx = deps.maxPerTxUsdc ?? MAX_PAYOUT_PER_TX_USDC;
  const currentAttempts = existing?.attempts ?? 0;
  const hasKey = deps.hasHotWalletKey ? deps.hasHotWalletKey() : defaultHasHotWalletKey();

  if (!hasKey || amountUsdc > maxPerTx) {
    const manual: RefundRecordState = {
      paymentId: input.paymentId,
      payerWallet: input.payerWallet.toLowerCase(),
      amountAtomic: input.amountAtomic,
      reason: input.reason,
      status: 'manual_review',
      attempts: currentAttempts,
      transactionHash: null,
      lastError: !hasKey
        ? 'PAYOUT_HOT_WALLET_PRIVATE_KEY not configured; refund queued for manual review.'
        : `Refund ($${amountUsdc}) exceeds per-tx limit ($${maxPerTx}).`,
    };
    if (deps.saveRefund) await deps.saveRefund(manual);
    return { ...manual, idempotentHit: false };
  }

  const nextAttempt = currentAttempts + 1;
  try {
    const transfer = deps.transferUsdc ?? defaultTransferUsdc;
    const txHash = await transfer(input.payerWallet, input.amountAtomic);
    const refunded: RefundRecordState = {
      paymentId: input.paymentId,
      payerWallet: input.payerWallet.toLowerCase(),
      amountAtomic: input.amountAtomic,
      reason: input.reason,
      status: 'refunded',
      attempts: nextAttempt,
      transactionHash: txHash,
      lastError: null,
    };
    if (deps.saveRefund) await deps.saveRefund(refunded);
    return { ...refunded, idempotentHit: false };
  } catch (err: any) {
    const failed: RefundRecordState = {
      paymentId: input.paymentId,
      payerWallet: input.payerWallet.toLowerCase(),
      amountAtomic: input.amountAtomic,
      reason: input.reason,
      status: 'failed',
      attempts: nextAttempt,
      transactionHash: null,
      lastError: err?.message || 'Refund transfer failed',
    };
    if (deps.saveRefund) await deps.saveRefund(failed);
    return { ...failed, idempotentHit: false };
  }
}

/**
 * Enforces listing-level LLM maxTokens cap before settlement/upstream call.
 */
export function checkLlmTokenCap(
  listingMaxTokens: number | null | undefined,
  bodyText?: string
): { allowed: boolean; requested?: number; cap?: number } {
  if (!listingMaxTokens || listingMaxTokens <= 0 || !bodyText) {
    return { allowed: true };
  }
  try {
    const parsed = JSON.parse(bodyText);
    const rawReq = parsed?.max_tokens ?? parsed?.maxTokens;
    if (rawReq !== undefined && rawReq !== null) {
      const requested = Number(rawReq);
      if (Number.isFinite(requested) && requested > listingMaxTokens) {
        return { allowed: false, requested, cap: listingMaxTokens };
      }
    }
  } catch {
    // Non-JSON body; cannot exceed JSON max_tokens field
  }
  return { allowed: true };
}
