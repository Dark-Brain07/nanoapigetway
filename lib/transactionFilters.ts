import type { PaymentRecord } from './db';

const EXCLUDED_TEST_PAYERS = new Set([
  '0x000000000000000000000000000000000000dead',
  '0x1111111111111111111111111111111111111111',
  '0x9999999999999999999999999999999999999999',
  '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
  'unknown',
  '',
]);

export function isTestOrSyntheticPayment(record: Pick<PaymentRecord, 'payer' | 'requestId' | 'paymentId'>): boolean {
  const payer = (record.payer || '').trim().toLowerCase();
  if (EXCLUDED_TEST_PAYERS.has(payer)) {
    return true;
  }
  const reqId = (record.requestId || '').trim().toLowerCase();
  const payId = (record.paymentId || '').trim().toLowerCase();
  if (reqId.startsWith('ci25_') || payId.startsWith('ci25_')) {
    return true;
  }
  return false;
}

export function filterPublicTransactions(
  records: PaymentRecord[],
  options?: { includeTest?: boolean; includeFailed?: boolean }
): PaymentRecord[] {
  const includeTest = Boolean(options?.includeTest);
  const includeFailed = Boolean(options?.includeFailed);

  const filtered = records.filter((r) => {
    if (!includeTest && isTestOrSyntheticPayment(r)) return false;
    if (!includeFailed && r.status !== 'settled') return false;
    return true;
  });

  // Deduplicate by settlementId / transactionHash, preferring server-recorded `req_` rows over `manual_` rows
  const byKey = new Map<string, PaymentRecord>();
  const ordered: PaymentRecord[] = [];

  for (const r of filtered) {
    const key = (r.transactionHash || r.settlementId || '').trim().toLowerCase();
    if (!key) {
      ordered.push(r);
      continue;
    }

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, r);
      ordered.push(r);
      continue;
    }

    const existingIsManual = (existing.requestId || '').startsWith('manual_');
    const currentIsManual = (r.requestId || '').startsWith('manual_');
    if (existingIsManual && !currentIsManual) {
      byKey.set(key, r);
      const idx = ordered.indexOf(existing);
      if (idx !== -1) ordered[idx] = r;
    }
  }

  return ordered;
}
