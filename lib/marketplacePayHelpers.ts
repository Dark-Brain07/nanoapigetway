import { ARC_CAIP2_NETWORK, ARC_USDC_CONTRACT } from './arcConfig';
import { MARKETPLACE_PLATFORM_FEE_PERCENT } from './marketplaceConfig';

export interface MarketplaceDirectAccept {
  scheme: string;
  network: string;
  asset: string;
  amount: string;
  payTo: string;
}

export type ChallengeValidationResult =
  | {
      valid: true;
      accept: MarketplaceDirectAccept;
      atomicAmount: string;
      payTo: string;
    }
  | {
      valid: false;
      error: string;
    };

const ZERO_ADDR = '0x0000000000000000000000000000000000000000';

/**
 * Validates an x402 V2 marketplace challenge before prompting the user's wallet.
 */
export function validateMarketplaceChallenge(
  challenge: any,
  expectedPriceUsdc: number,
  expectedAtomicAmount?: string
): ChallengeValidationResult {
  if (!challenge || !Array.isArray(challenge.accepts) || challenge.accepts.length === 0) {
    return { valid: false, error: 'Malformed 402 challenge: missing payment requirements.' };
  }

  const direct = challenge.accepts.find(
    (a: any) => a?.scheme === 'direct-arc' && a?.network === ARC_CAIP2_NETWORK
  );

  if (!direct) {
    return {
      valid: false,
      error: `Challenge missing direct-arc requirement on Arc Mainnet (${ARC_CAIP2_NETWORK}).`,
    };
  }

  const payTo = String(direct.payTo || '').trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(payTo) || payTo.toLowerCase() === ZERO_ADDR) {
    return { valid: false, error: 'Invalid payment receiver address (payTo) in 402 challenge.' };
  }

  const asset = String(direct.asset || '').trim();
  if (asset.toLowerCase() !== ARC_USDC_CONTRACT.toLowerCase()) {
    return {
      valid: false,
      error: `Unexpected payment asset (${asset}). Expected Arc USDC (${ARC_USDC_CONTRACT}).`,
    };
  }

  const expectedAtomic =
    expectedAtomicAmount && /^\d+$/.test(expectedAtomicAmount)
      ? expectedAtomicAmount
      : Math.round(expectedPriceUsdc * 1_000_000).toString();
  const actualAtomic = String(direct.amount || '').trim();

  if (!/^\d+$/.test(actualAtomic) || BigInt(actualAtomic) <= 0n) {
    return { valid: false, error: 'Invalid atomic amount in 402 challenge.' };
  }

  if (actualAtomic !== expectedAtomic) {
    return {
      valid: false,
      error: `Challenge amount (${actualAtomic}) does not match listing price (${expectedAtomic} atomic USDC).`,
    };
  }

  return {
    valid: true,
    accept: direct,
    atomicAmount: actualAtomic,
    payTo,
  };
}

export function computeDisplayFeeSplit(
  priceUsdc: number,
  feePercent = MARKETPLACE_PLATFORM_FEE_PERCENT
) {
  const grossAtomic = BigInt(Math.round(priceUsdc * 1_000_000));
  const feeAtomic = (grossAtomic * BigInt(feePercent)) / 100n;
  const netAtomic = grossAtomic - feeAtomic;
  return {
    grossUsd: `$${(Number(grossAtomic) / 1_000_000).toFixed(4).replace(/0+$/, '').replace(/\.$/, '.00')}`,
    feeUsd: `$${(Number(feeAtomic) / 1_000_000).toFixed(4).replace(/0+$/, '').replace(/\.$/, '.00')}`,
    netUsd: `$${(Number(netAtomic) / 1_000_000).toFixed(4).replace(/0+$/, '').replace(/\.$/, '.00')}`,
    feePercent,
    providerPercent: 100 - feePercent,
  };
}

export function classifyMarketplacePayError(
  err: any,
  statusCode?: number,
  body?: any
): string {
  const raw = String(err?.shortMessage || err?.message || body?.error || '').trim();
  const lower = raw.toLowerCase();

  if (
    err?.code === 4001 ||
    lower.includes('user rejected') ||
    lower.includes('user denied') ||
    lower.includes('rejected the request')
  ) {
    return 'Wallet payment cancelled by user. No USDC was sent.';
  }

  if (lower.includes('chain') && (lower.includes('mismatch') || lower.includes('switch'))) {
    return 'Wrong network selected. Please switch your wallet to Arc Mainnet (Chain ID 5042).';
  }

  if (
    lower.includes('insufficient funds') ||
    lower.includes('exceeds balance') ||
    lower.includes('transfer amount exceeds balance')
  ) {
    return 'Insufficient USDC balance on Arc Mainnet for this call.';
  }

  if (statusCode === 502 || statusCode === 503) {
    const refund = body?.refundStatus ? ` Refund status: ${body.refundStatus}.` : '';
    return `${body?.error || `Upstream error (${statusCode}).`}${refund}`;
  }

  return raw || 'Marketplace call failed.';
}

export interface PendingMarketplacePayment {
  listingId: string;
  proxyPath: string;
  payer: string;
  txHash: string;
  amount: string;
  payTo: string;
  createdAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const PENDING_PAYMENT_STALE_MS = 24 * 60 * 60 * 1000;

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function getPendingPaymentStorageKey(listingId: string, payerWallet: string): string {
  return `nanoapi_pending_mp_pay_v1:${listingId.trim()}:${payerWallet.trim().toLowerCase()}`;
}

export function savePendingMarketplacePayment(
  record: PendingMarketplacePayment,
  storage?: StorageLike | null
): void {
  const store = resolveStorage(storage);
  if (!store) return;
  const payer = String(record.payer || '').trim().toLowerCase();
  const txHash = String(record.txHash || '').trim();
  const listingId = String(record.listingId || '').trim();
  if (!listingId || !/^0x[a-f0-9]{40}$/.test(payer) || !/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
    return;
  }

  // Only persist non-sensitive public payment metadata (no secrets, keys, signatures, or upstream URLs).
  const safeRecord: PendingMarketplacePayment = {
    listingId,
    proxyPath: String(record.proxyPath || '').trim(),
    payer,
    txHash,
    amount: String(record.amount || '').trim(),
    payTo: String(record.payTo || '').trim(),
    createdAt: Number(record.createdAt) || Date.now(),
  };

  try {
    store.setItem(getPendingPaymentStorageKey(listingId, payer), JSON.stringify(safeRecord));
  } catch {
    // Ignore storage quota/privacy-mode errors
  }
}

export function loadPendingMarketplacePayment(
  listingId: string,
  payerWallet: string,
  storage?: StorageLike | null,
  nowMs = Date.now()
): { record: PendingMarketplacePayment; isOld: boolean } | null {
  const store = resolveStorage(storage);
  const cleanWallet = String(payerWallet || '').trim().toLowerCase();
  if (!store || !listingId || !/^0x[a-f0-9]{40}$/.test(cleanWallet)) return null;

  try {
    const raw = store.getItem(getPendingPaymentStorageKey(listingId, cleanWallet));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingMarketplacePayment>;
    if (
      parsed.listingId !== listingId ||
      String(parsed.payer || '').toLowerCase() !== cleanWallet ||
      !/^0x[a-fA-F0-9]{64}$/.test(String(parsed.txHash || '')) ||
      !/^\d+$/.test(String(parsed.amount || ''))
    ) {
      return null;
    }

    const createdAt = Number(parsed.createdAt) || 0;
    const isOld = createdAt > 0 && nowMs - createdAt >= PENDING_PAYMENT_STALE_MS;
    return {
      record: {
        listingId: parsed.listingId,
        proxyPath: String(parsed.proxyPath || ''),
        payer: cleanWallet,
        txHash: String(parsed.txHash),
        amount: String(parsed.amount),
        payTo: String(parsed.payTo || ''),
        createdAt,
      },
      isOld,
    };
  } catch {
    return null;
  }
}

export function clearPendingMarketplacePayment(
  listingId: string,
  payerWallet: string,
  storage?: StorageLike | null
): void {
  const store = resolveStorage(storage);
  if (!store || !listingId || !payerWallet) return;
  try {
    store.removeItem(getPendingPaymentStorageKey(listingId, payerWallet));
  } catch {
    // Ignore storage errors
  }
}
