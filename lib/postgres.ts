import { Pool } from 'pg';
import type { PaymentRecord, PaymentStatus } from './db';

declare global {
  // eslint-disable-next-line no-var
  var __nanoapiPgPool: Pool | undefined;
}

export function isPostgresConfigured(): boolean {
  const url = (process.env.DATABASE_URL || '').trim();
  return (
    Boolean(url) &&
    !url.includes('USER:PASSWORD@HOST') &&
    (url.startsWith('postgres://') || url.startsWith('postgresql://'))
  );
}

export function getPgPool(): Pool | null {
  if (!isPostgresConfigured()) return null;

  if (!global.__nanoapiPgPool) {
    const connectionString = process.env.DATABASE_URL!.trim();
    const isLocal = connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    global.__nanoapiPgPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 10000,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });
  }
  return global.__nanoapiPgPool;
}

function mapRowToPaymentRecord(row: any): PaymentRecord {
  return {
    id: String(row.id),
    requestId: String(row.request_id || ''),
    paymentId: String(row.payment_id),
    nonce: row.nonce ? String(row.nonce) : undefined,
    payer: String(row.payer),
    seller: String(row.seller),
    endpoint: String(row.endpoint),
    amount: String(row.amount),
    amountUsd: row.amount_usd ? String(row.amount_usd) : undefined,
    asset: String(row.asset),
    network: String(row.network),
    scheme: String(row.scheme),
    status: row.status as PaymentStatus,
    settlementId: row.settlement_id ? String(row.settlement_id) : null,
    transactionHash: row.transaction_hash ? String(row.transaction_hash) : null,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    error: row.error ? String(row.error) : null,
    metadata: (row.metadata && typeof row.metadata === 'object' ? row.metadata : {}) as Record<string, unknown>,
  };
}

export async function pgIsPaymentReplayed(nonceOrPaymentId: string): Promise<boolean> {
  const pool = getPgPool();
  if (!pool) return false;

  const { rows } = await pool.query(
    `select status from public.payments
     where payment_id = $1
        or nonce = $1
        or (status = 'settled' and (lower(transaction_hash) = lower($1) or lower(settlement_id) = lower($1)))
     limit 1`,
    [nonceOrPaymentId]
  );
  return rows.length > 0 && rows[0].status === 'settled';
}

export async function pgFindSettledPaymentByTxOrSettlement(
  txOrSettlementId: string
): Promise<PaymentRecord | null> {
  const pool = getPgPool();
  if (!pool || !txOrSettlementId) return null;

  const { rows } = await pool.query(
    `select * from public.payments
     where status = 'settled'
       and (lower(settlement_id) = lower($1) or lower(transaction_hash) = lower($1))
     order by created_at asc
     limit 1`,
    [txOrSettlementId]
  );
  return rows[0] ? mapRowToPaymentRecord(rows[0]) : null;
}

export async function pgCreatePaymentRecord(record: PaymentRecord): Promise<PaymentRecord> {
  const pool = getPgPool();
  if (!pool) return record;

  const nonceKey = record.nonce || record.paymentId;
  const existingRes = await pool.query(
    `select * from public.payments where nonce = $1 or payment_id = $2 limit 1`,
    [nonceKey, record.paymentId]
  );

  if (existingRes.rows[0]) {
    const existing = mapRowToPaymentRecord(existingRes.rows[0]);
    if (existing.status === 'settled') {
      throw new Error(`Payment already settled (idempotency key: ${nonceKey})`);
    }
    const updRes = await pool.query(
      `update public.payments set
        request_id = $2,
        endpoint = $3,
        amount = $4,
        amount_usd = $5,
        payer = $6,
        seller = $7,
        status = 'pending',
        error = null,
        transaction_hash = coalesce($8, transaction_hash),
        updated_at = now()
      where id = $1::uuid
      returning *`,
      [
        existing.id,
        record.requestId || '',
        record.endpoint,
        record.amount,
        record.amountUsd || '$0.000',
        record.payer,
        record.seller,
        record.transactionHash ?? null,
      ]
    );
    return updRes.rows[0] ? mapRowToPaymentRecord(updRes.rows[0]) : existing;
  }

  await pool.query(
    `insert into public.payments (
      id, request_id, payment_id, nonce, payer, seller, endpoint,
      amount, amount_usd, asset, network, scheme, status,
      settlement_id, transaction_hash, created_at, updated_at, error, metadata
    ) values (
      $1::uuid, $2, $3, $4, $5, $6, $7,
      $8, $9, $10, $11, $12, $13,
      $14, $15, $16::timestamptz, $17::timestamptz, $18, $19::jsonb
    )
    on conflict (payment_id) do nothing`,
    [
      record.id,
      record.requestId || '',
      record.paymentId,
      nonceKey,
      record.payer,
      record.seller,
      record.endpoint,
      record.amount,
      record.amountUsd || '$0.000',
      record.asset,
      record.network,
      record.scheme,
      record.status,
      record.settlementId ?? null,
      record.transactionHash ?? null,
      record.createdAt,
      record.updatedAt,
      record.error ?? null,
      JSON.stringify(record.metadata || {}),
    ]
  );

  return record;
}

export async function pgUpdatePaymentRecord(
  idOrPaymentId: string,
  updates: Partial<Omit<PaymentRecord, 'id' | 'createdAt'>>
): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;

  await pool.query(
    `update public.payments set
      status = coalesce($2, status),
      settlement_id = coalesce($3, settlement_id),
      transaction_hash = coalesce($4, transaction_hash),
      error = coalesce($5, error),
      metadata = case when $6::jsonb is not null then $6::jsonb else metadata end,
      payer = coalesce($7, payer),
      updated_at = now()
    where id::text = $1 or payment_id = $1`,
    [
      idOrPaymentId,
      updates.status ?? null,
      updates.settlementId ?? null,
      updates.transactionHash ?? null,
      updates.error ?? null,
      updates.metadata ? JSON.stringify(updates.metadata) : null,
      updates.payer ?? null,
    ]
  );
}

export async function pgGetPaymentRecords(filter?: {
  payer?: string;
  seller?: string;
  endpoint?: string;
  status?: PaymentStatus;
  limit?: number;
}): Promise<PaymentRecord[] | null> {
  const pool = getPgPool();
  if (!pool) return null;

  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filter?.payer) {
    params.push(filter.payer.toLowerCase());
    clauses.push(`lower(payer) = $${params.length}`);
  }
  if (filter?.seller) {
    params.push(filter.seller.toLowerCase());
    clauses.push(`lower(seller) = $${params.length}`);
  }
  if (filter?.endpoint) {
    params.push(filter.endpoint);
    clauses.push(`endpoint = $${params.length}`);
  }
  if (filter?.status) {
    params.push(filter.status);
    clauses.push(`status = $${params.length}`);
  }

  params.push(filter?.limit || 100);
  const where = clauses.length > 0 ? `where ${clauses.join(' and ')}` : '';
  const { rows } = await pool.query(
    `select * from public.payments ${where} order by created_at desc limit $${params.length}`,
    params
  );

  return rows.map(mapRowToPaymentRecord);
}

export async function pgGetPaymentRecordById(idOrPaymentId: string): Promise<PaymentRecord | null> {
  const pool = getPgPool();
  if (!pool) return null;

  const { rows } = await pool.query(
    `select * from public.payments where id::text = $1 or payment_id = $1 limit 1`,
    [idOrPaymentId]
  );
  return rows[0] ? mapRowToPaymentRecord(rows[0]) : null;
}

export async function pgRecordCall(entry: {
  paymentId: string;
  listingId?: string | null;
  endpoint: string;
  status: string;
  latencyMs: number;
}): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;

  await pool.query(
    `insert into public.calls (payment_id, listing_id, endpoint, status, latency_ms)
     values ($1, $2::uuid, $3, $4, $5)`,
    [entry.paymentId, entry.listingId || null, entry.endpoint, entry.status, Math.max(0, Math.round(entry.latencyMs))]
  );
}

export async function pgGetRefundByPaymentId(paymentId: string) {
  const pool = getPgPool();
  if (!pool) return null;

  const { rows } = await pool.query(
    `select payment_id, payer_wallet, amount_atomic, reason, status, attempts, transaction_hash, last_error
     from public.refunds
     where payment_id = $1
     limit 1`,
    [paymentId]
  );
  if (!rows[0]) return null;
  return {
    paymentId: String(rows[0].payment_id),
    payerWallet: String(rows[0].payer_wallet),
    amountAtomic: String(rows[0].amount_atomic),
    reason: String(rows[0].reason),
    status: rows[0].status as 'pending' | 'refunded' | 'failed' | 'manual_review',
    attempts: Number(rows[0].attempts || 0),
    transactionHash: rows[0].transaction_hash ? String(rows[0].transaction_hash) : null,
    lastError: rows[0].last_error ? String(rows[0].last_error) : null,
  };
}

export async function pgSaveRefund(state: {
  paymentId: string;
  payerWallet: string;
  amountAtomic: string;
  reason: string;
  status: 'pending' | 'refunded' | 'failed' | 'manual_review';
  attempts: number;
  transactionHash: string | null;
  lastError: string | null;
}): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;

  await pool.query(
    `insert into public.refunds (
      payment_id, payer_wallet, amount_atomic, reason, status, attempts, transaction_hash, last_error, updated_at
    ) values ($1, $2, $3, $4, $5, $6, $7, $8, now())
    on conflict (payment_id) do update set
      status = excluded.status,
      attempts = excluded.attempts,
      transaction_hash = coalesce(excluded.transaction_hash, public.refunds.transaction_hash),
      last_error = excluded.last_error,
      updated_at = now()`,
    [
      state.paymentId,
      state.payerWallet,
      state.amountAtomic,
      state.reason,
      state.status,
      state.attempts,
      state.transactionHash,
      state.lastError,
    ]
  );
}

export async function pgGetPayoutByPaymentId(paymentId: string) {
  const pool = getPgPool();
  if (!pool) return null;

  const { rows } = await pool.query(
    `select payment_id, payout_wallet, amount_atomic, fee_atomic, net_atomic, status, attempts, transaction_hash, last_error, next_retry_at
     from public.payouts
     where payment_id = $1
     limit 1`,
    [paymentId]
  );
  if (!rows[0]) return null;
  return {
    paymentId: String(rows[0].payment_id),
    providerWallet: String(rows[0].payout_wallet),
    grossAtomic: String(rows[0].amount_atomic),
    feeAtomic: String(rows[0].fee_atomic),
    netAtomic: String(rows[0].net_atomic),
    status: rows[0].status as 'pending' | 'paid' | 'failed' | 'manual_review',
    attempts: Number(rows[0].attempts || 0),
    transactionHash: rows[0].transaction_hash ? String(rows[0].transaction_hash) : null,
    lastError: rows[0].last_error ? String(rows[0].last_error) : null,
    nextRetryAt: rows[0].next_retry_at instanceof Date ? rows[0].next_retry_at.toISOString() : (rows[0].next_retry_at ? String(rows[0].next_retry_at) : null),
  };
}

export async function pgGetDailyPaidUsdc(): Promise<number> {
  const pool = getPgPool();
  if (!pool) return 0;

  const { rows } = await pool.query(
    `select coalesce(sum(net_atomic::bigint), 0) as total_atomic
     from public.payouts
     where status = 'paid'
       and updated_at >= date_trunc('day', now() at time zone 'utc')`
  );
  const totalAtomic = Number(rows[0]?.total_atomic || 0);
  return Number((totalAtomic / 1_000_000).toFixed(6));
}

export async function pgUpdateOrSavePayoutState(state: {
  paymentId: string;
  status: 'pending' | 'paid' | 'failed' | 'manual_review';
  attempts: number;
  transactionHash: string | null;
  lastError: string | null;
  nextRetryAt: string | null;
}): Promise<void> {
  const pool = getPgPool();
  if (!pool) return;

  await pool.query(
    `update public.payouts set
      status = $2,
      attempts = $3,
      transaction_hash = coalesce($4, transaction_hash),
      last_error = $5,
      next_retry_at = $6::timestamptz,
      updated_at = now()
     where payment_id = $1`,
    [
      state.paymentId,
      state.status,
      state.attempts,
      state.transactionHash,
      state.lastError,
      state.nextRetryAt,
    ]
  );
}
