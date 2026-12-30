import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { MARKETPLACE_PLATFORM_FEE_PERCENT, MarketplaceCategory } from './marketplaceConfig';
import { getPgPool, isPostgresConfigured, pgRecordCall } from './postgres';
import { decryptProviderSecret, encryptProviderSecret } from './secretCrypto';

export type ListingStatus = 'draft' | 'pending_test' | 'pending_approval' | 'live' | 'paused' | 'flagged' | 'rejected';

export interface MarketplaceListing {
  id: string;
  providerId: string;
  providerWallet: string;
  name: string;
  description: string;
  category: MarketplaceCategory;
  tags: string[];
  upstreamUrl: string;
  healthCheckUrl: string;
  method: 'GET' | 'POST';
  pathSlug: string;
  paramsDescription: string;
  exampleRequest: string;
  exampleResponse: string;
  priceUsdc: number;
  atomicAmount: string;
  rateLimitPerMin: number;
  timeoutMs: number;
  maxTokens?: number | null;
  encryptedSecret?: string | null;
  secretHeaderName?: string | null;
  secretLast4?: string | null;
  status: ListingStatus;
  reportsCount: number;
  callsSold: number;
  successCount: number;
  failCount: number;
  totalLatencyMs: number;
  lastHealthLatencyMs?: number | null;
  revenueGrossUsdc: number;
  providerEarnedUsdc: number;
  platformFeeUsdc: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicMarketplaceListing {
  id: string;
  providerId: string;
  providerWallet: string;
  name: string;
  description: string;
  category: MarketplaceCategory;
  tags: string[];
  method: 'GET' | 'POST';
  pathSlug: string;
  proxyPath: string;
  paramsDescription: string;
  exampleRequest: string;
  exampleResponse: string;
  priceUsdc: number;
  priceUsd: string;
  atomicAmount: string;
  platformFeePercent: number;
  rateLimitPerMin: number;
  timeoutMs: number;
  maxTokens: number | null;
  hasSecret: boolean;
  secretLast4: string | null;
  status: ListingStatus;
  reportsCount: number;
  callsSold: number;
  successRate: number | null;
  avgLatencyMs: number | null;
  lastHealthLatencyMs: number | null;
  revenueGrossUsdc: number;
  providerEarnedUsdc: number;
  createdAt: string;
  updatedAt: string;
}

export interface MarketplacePayout {
  id: string;
  listingId: string;
  listingName: string;
  providerWallet: string;
  consumerWallet: string;
  grossUsdc: number;
  platformFeeUsdc: number;
  netProviderUsdc: number;
  settlementId: string;
  transactionHash?: string | null;
  status?: 'pending' | 'paid' | 'failed';
  createdAt: string;
}

interface MarketplaceSchema {
  listings: MarketplaceListing[];
  payouts: MarketplacePayout[];
}

const DB_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DB_DIR, 'marketplace_db.json');

let memoryStore: MarketplaceSchema | null = null;
let writeLock: Promise<void> = Promise.resolve();

function ensureJsonDb(): MarketplaceSchema {
  if (memoryStore) return memoryStore;
  try {
    if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')) as MarketplaceSchema;
      memoryStore = {
        listings: parsed.listings || [],
        payouts: parsed.payouts || [],
      };
      return memoryStore;
    }
  } catch (err) {
    console.warn('[MarketplaceDB] JSON fallback read error:', err);
  }
  memoryStore = { listings: [], payouts: [] };
  persistJsonSync(memoryStore);
  return memoryStore;
}

function persistJsonSync(data: MarketplaceSchema) {
  try {
    if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
    const tmp = `${DB_FILE}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('[MarketplaceDB] JSON fallback write error:', err);
  }
}

async function withLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const prev = writeLock;
  let release: () => void;
  writeLock = new Promise<void>((r) => {
    release = r;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release!();
  }
}

function atomicToUsdc(atomic: string | number | null | undefined): number {
  const num = Number(atomic || 0);
  return Number.isFinite(num) ? Number((num / 1_000_000).toFixed(6)) : 0;
}

function usdcNumToAtomic(usdc: number): string {
  return Math.round(usdc * 1_000_000).toString();
}

function walletToProviderSlug(wallet: string): string {
  return wallet.toLowerCase().slice(2, 12);
}

function mapPgRowToListing(row: any): MarketplaceListing {
  const priceUsdc = atomicToUsdc(row.price_atomic);
  const encryptedEnvelope =
    row.encrypted_key && row.iv && row.auth_tag
      ? `v1:${row.iv}:${row.auth_tag}:${row.encrypted_key}`
      : null;

  return {
    id: String(row.id),
    providerId: walletToProviderSlug(String(row.wallet_address)),
    providerWallet: String(row.wallet_address),
    name: String(row.name),
    description: String(row.description || ''),
    category: (row.category || 'Developer Tools') as MarketplaceCategory,
    tags: Array.isArray(row.tags) ? row.tags : [],
    upstreamUrl: String(row.upstream_url),
    healthCheckUrl: String(row.health_check_url || row.upstream_url),
    method: (row.method || 'GET') as 'GET' | 'POST',
    pathSlug: String(row.path),
    paramsDescription: String(row.params_description || ''),
    exampleRequest: String(row.example_request || ''),
    exampleResponse: String(row.example_response || ''),
    priceUsdc,
    atomicAmount: String(row.price_atomic),
    rateLimitPerMin: Number(row.rate_limit_per_min || 60),
    timeoutMs: Number(row.timeout_ms || 8000),
    maxTokens: row.max_tokens !== null && row.max_tokens !== undefined ? Number(row.max_tokens) : null,
    encryptedSecret: encryptedEnvelope,
    secretHeaderName: row.secret_header_name ? String(row.secret_header_name) : 'Authorization',
    secretLast4: row.key_hint ? String(row.key_hint) : null,
    status: row.status as ListingStatus,
    reportsCount: Number(row.reports_count || 0),
    callsSold: Number(row.calls_sold || 0),
    successCount: Number(row.success_count || 0),
    failCount: Number(row.fail_count || 0),
    totalLatencyMs: Number(row.total_latency_ms || 0),
    lastHealthLatencyMs: row.last_health_latency_ms !== null && row.last_health_latency_ms !== undefined
      ? Number(row.last_health_latency_ms)
      : null,
    revenueGrossUsdc: atomicToUsdc(row.revenue_gross_atomic),
    providerEarnedUsdc: atomicToUsdc(row.provider_earned_atomic),
    platformFeeUsdc: atomicToUsdc(row.platform_fee_atomic),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

export function toPublicListing(l: MarketplaceListing): PublicMarketplaceListing {
  const totalAttempts = l.successCount + l.failCount;
  const successRate = totalAttempts > 0 ? Math.round((l.successCount / totalAttempts) * 1000) / 10 : null;
  const avgLatencyMs = l.successCount > 0 ? Math.round(l.totalLatencyMs / l.successCount) : null;

  return {
    id: l.id,
    providerId: l.providerId,
    providerWallet: l.providerWallet,
    name: l.name,
    description: l.description,
    category: l.category,
    tags: l.tags,
    method: l.method,
    pathSlug: l.pathSlug,
    proxyPath: `/api/marketplace/${l.providerId}/${l.pathSlug}`,
    paramsDescription: l.paramsDescription,
    exampleRequest: l.exampleRequest,
    exampleResponse: l.exampleResponse,
    priceUsdc: l.priceUsdc,
    priceUsd: `$${l.priceUsdc}`,
    atomicAmount: l.atomicAmount,
    platformFeePercent: MARKETPLACE_PLATFORM_FEE_PERCENT,
    rateLimitPerMin: l.rateLimitPerMin,
    timeoutMs: l.timeoutMs,
    maxTokens: l.maxTokens ?? null,
    hasSecret: Boolean(l.encryptedSecret || l.secretLast4),
    secretLast4: l.secretLast4 || null,
    status: l.status,
    reportsCount: l.reportsCount,
    callsSold: l.callsSold,
    successRate,
    avgLatencyMs,
    lastHealthLatencyMs: l.lastHealthLatencyMs ?? null,
    revenueGrossUsdc: l.revenueGrossUsdc,
    providerEarnedUsdc: l.providerEarnedUsdc,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
  };
}

const PG_LISTING_SELECT = `
  select
    l.*,
    p.wallet_address,
    ps.encrypted_key,
    ps.key_hint,
    ps.iv,
    ps.auth_tag
  from public.listings l
  join public.providers p on p.id = l.provider_id
  left join public.provider_secrets ps on ps.listing_id = l.id
`;

export async function getMarketplaceListings(filter?: {
  status?: ListingStatus;
  category?: string;
  search?: string;
  maxPrice?: number;
  providerWallet?: string;
}): Promise<MarketplaceListing[]> {
  if (isPostgresConfigured()) {
    const pool = getPgPool()!;
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filter?.status) {
      params.push(filter.status);
      clauses.push(`l.status = $${params.length}`);
    }
    if (filter?.category && filter.category !== 'All') {
      params.push(filter.category);
      clauses.push(`l.category = $${params.length}`);
    }
    if (filter?.providerWallet) {
      params.push(filter.providerWallet.toLowerCase());
      clauses.push(`p.wallet_address = $${params.length}`);
    }
    if (filter?.maxPrice !== undefined && !isNaN(filter.maxPrice)) {
      params.push(Math.round(filter.maxPrice * 1_000_000));
      clauses.push(`l.price_atomic::bigint <= $${params.length}`);
    }
    if (filter?.search) {
      params.push(`%${filter.search.toLowerCase()}%`);
      clauses.push(`(lower(l.name) like $${params.length} or lower(l.description) like $${params.length})`);
    }

    const where = clauses.length > 0 ? `where ${clauses.join(' and ')}` : '';
    const { rows } = await pool.query(`${PG_LISTING_SELECT} ${where} order by l.created_at desc`, params);
    return rows.map(mapPgRowToListing);
  }

  const db = ensureJsonDb();
  let list = db.listings;
  if (filter?.status) list = list.filter((l) => l.status === filter.status);
  if (filter?.category && filter.category !== 'All') list = list.filter((l) => l.category === filter.category);
  if (filter?.maxPrice !== undefined && !isNaN(filter.maxPrice)) list = list.filter((l) => l.priceUsdc <= filter.maxPrice!);
  if (filter?.providerWallet) {
    const w = filter.providerWallet.toLowerCase();
    list = list.filter((l) => l.providerWallet.toLowerCase() === w);
  }
  if (filter?.search) {
    const q = filter.search.toLowerCase();
    list = list.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q) ||
        l.tags.some((t) => t.toLowerCase().includes(q))
    );
  }
  return list;
}

export async function findListingByProxy(
  providerId: string,
  pathSlug: string
): Promise<MarketplaceListing | null> {
  if (isPostgresConfigured()) {
    const pool = getPgPool()!;
    const { rows } = await pool.query(
      `${PG_LISTING_SELECT} where substr(p.wallet_address, 3, 10) = $1 and l.path = $2 limit 1`,
      [providerId.toLowerCase(), pathSlug.toLowerCase()]
    );
    return rows[0] ? mapPgRowToListing(rows[0]) : null;
  }

  const db = ensureJsonDb();
  return db.listings.find((l) => l.providerId === providerId && l.pathSlug === pathSlug) || null;
}

export async function getMarketplaceListingById(id: string): Promise<MarketplaceListing | null> {
  if (isPostgresConfigured()) {
    const pool = getPgPool()!;
    const { rows } = await pool.query(
      `${PG_LISTING_SELECT} where l.id::text = $1 limit 1`,
      [id]
    );
    return rows[0] ? mapPgRowToListing(rows[0]) : null;
  }

  const db = ensureJsonDb();
  return db.listings.find((l) => l.id === id) || null;
}

export async function createMarketplaceListing(
  input: Omit<
    MarketplaceListing,
    | 'id'
    | 'reportsCount'
    | 'callsSold'
    | 'successCount'
    | 'failCount'
    | 'totalLatencyMs'
    | 'revenueGrossUsdc'
    | 'providerEarnedUsdc'
    | 'platformFeeUsdc'
    | 'createdAt'
    | 'updatedAt'
  > & { rawSecret?: string | null }
): Promise<MarketplaceListing> {
  if (isPostgresConfigured()) {
    const pool = getPgPool()!;
    const client = await pool.connect();
    try {
      await client.query('begin');
      const walletLower = input.providerWallet.toLowerCase();

      const provRes = await client.query(
        `insert into public.providers (wallet_address, status)
         values ($1, 'active')
         on conflict (wallet_address) do update set wallet_address = excluded.wallet_address
         returning id`,
        [walletLower]
      );
      const providerUuid = provRes.rows[0].id;

      const dupRes = await client.query(
        `select id from public.listings where provider_id = $1 and path = $2 limit 1`,
        [providerUuid, input.pathSlug]
      );
      if (dupRes.rows.length > 0) {
        throw new Error(`Endpoint slug '${input.pathSlug}' already exists for this provider.`);
      }

      const listingRes = await client.query(
        `insert into public.listings (
          provider_id, name, description, category, upstream_url, health_check_url,
          method, path, price_atomic, price_usd, status, tags, params_description,
          example_request, example_response, secret_header_name, rate_limit_per_min,
          timeout_ms, last_health_latency_ms
        ) values (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12::jsonb, $13,
          $14, $15, $16, $17,
          $18, $19
        ) returning id`,
        [
          providerUuid,
          input.name,
          input.description,
          input.category,
          input.upstreamUrl,
          input.healthCheckUrl,
          input.method,
          input.pathSlug,
          input.atomicAmount,
          `$${input.priceUsdc}`,
          input.status,
          JSON.stringify(input.tags || []),
          input.paramsDescription || '',
          input.exampleRequest || '',
          input.exampleResponse || '',
          input.secretHeaderName || 'Authorization',
          input.rateLimitPerMin,
          input.timeoutMs,
          input.lastHealthLatencyMs ?? null,
        ]
      );
      const listingId = listingRes.rows[0].id;

      if (input.rawSecret && input.rawSecret.trim()) {
        const enc = encryptProviderSecret(input.rawSecret.trim());
        await client.query(
          `insert into public.provider_secrets (listing_id, encrypted_key, key_hint, iv, auth_tag)
           values ($1, $2, $3, $4, $5)`,
          [listingId, enc.encryptedKey, enc.keyHint, enc.iv, enc.authTag]
        );
      }

      await client.query('commit');
      const fullRes = await pool.query(`${PG_LISTING_SELECT} where l.id = $1`, [listingId]);
      return mapPgRowToListing(fullRes.rows[0]);
    } catch (err) {
      await client.query('rollback').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  return withLock(() => {
    const db = ensureJsonDb();
    const duplicate = db.listings.find(
      (l) => l.providerId === input.providerId && l.pathSlug === input.pathSlug
    );
    if (duplicate) {
      throw new Error(`Endpoint slug '${input.pathSlug}' already exists for this provider.`);
    }

    const now = new Date().toISOString();
    const listing: MarketplaceListing = {
      ...input,
      id: `lst_${crypto.randomBytes(6).toString('hex')}`,
      reportsCount: 0,
      callsSold: 0,
      successCount: 0,
      failCount: 0,
      totalLatencyMs: 0,
      revenueGrossUsdc: 0,
      providerEarnedUsdc: 0,
      platformFeeUsdc: 0,
      createdAt: now,
      updatedAt: now,
    };

    db.listings.unshift(listing);
    persistJsonSync(db);
    return listing;
  });
}

export async function updateMarketplaceListing(
  id: string,
  updater: (l: MarketplaceListing) => void,
  newRawSecret?: string | null
): Promise<MarketplaceListing | null> {
  if (isPostgresConfigured()) {
    const pool = getPgPool()!;
    const existingRes = await pool.query(`${PG_LISTING_SELECT} where l.id::text = $1 limit 1`, [id]);
    if (existingRes.rows.length === 0) return null;

    const current = mapPgRowToListing(existingRes.rows[0]);
    const before = { ...current };
    updater(current);

    await pool.query(
      `update public.listings set
        status = $2,
        price_atomic = $3,
        price_usd = $4,
        reports_count = $5,
        secret_header_name = $6,
        updated_at = now()
      where id::text = $1`,
      [
        id,
        current.status,
        current.atomicAmount,
        `$${current.priceUsdc}`,
        current.reportsCount,
        current.secretHeaderName || 'Authorization',
      ]
    );

    if (newRawSecret && newRawSecret.trim() && current.providerWallet.toLowerCase() === before.providerWallet.toLowerCase()) {
      const enc = encryptProviderSecret(newRawSecret.trim());
      await pool.query(
        `insert into public.provider_secrets (listing_id, encrypted_key, key_hint, iv, auth_tag)
         values ($1::uuid, $2, $3, $4, $5)
         on conflict (listing_id) do update set
           encrypted_key = excluded.encrypted_key,
           key_hint = excluded.key_hint,
           iv = excluded.iv,
           auth_tag = excluded.auth_tag,
           updated_at = now()`,
        [id, enc.encryptedKey, enc.keyHint, enc.iv, enc.authTag]
      );
    }

    const updatedRes = await pool.query(`${PG_LISTING_SELECT} where l.id::text = $1 limit 1`, [id]);
    return updatedRes.rows[0] ? mapPgRowToListing(updatedRes.rows[0]) : null;
  }

  return withLock(() => {
    const db = ensureJsonDb();
    const item = db.listings.find((l) => l.id === id);
    if (!item) return null;
    updater(item);
    item.updatedAt = new Date().toISOString();
    persistJsonSync(db);
    return item;
  });
}

export async function deleteMarketplaceListing(id: string, providerWallet: string): Promise<boolean> {
  if (isPostgresConfigured()) {
    const pool = getPgPool()!;
    const res = await pool.query(
      `delete from public.listings l
       using public.providers p
       where l.provider_id = p.id
         and l.id::text = $1
         and p.wallet_address = $2`,
      [id, providerWallet.toLowerCase()]
    );
    return (res.rowCount || 0) > 0;
  }

  return withLock(() => {
    const db = ensureJsonDb();
    const idx = db.listings.findIndex(
      (l) => l.id === id && l.providerWallet.toLowerCase() === providerWallet.toLowerCase()
    );
    if (idx === -1) return false;
    db.listings.splice(idx, 1);
    persistJsonSync(db);
    return true;
  });
}

export async function decryptListingSecretForCall(listing: MarketplaceListing): Promise<string | null> {
  if (isPostgresConfigured()) {
    const pool = getPgPool()!;
    const { rows } = await pool.query(
      `select encrypted_key, iv, auth_tag from public.provider_secrets where listing_id::text = $1 limit 1`,
      [listing.id]
    );
    if (rows.length === 0) return null;
    return decryptProviderSecret({
      encryptedKey: rows[0].encrypted_key,
      iv: rows[0].iv,
      authTag: rows[0].auth_tag,
    });
  }

  if (!listing.encryptedSecret) return null;
  const parts = listing.encryptedSecret.split(':');
  if (parts.length === 4 && parts[0] === 'v1') {
    return decryptProviderSecret({ iv: parts[1], authTag: parts[2], encryptedKey: parts[3] });
  }
  return null;
}

export async function recordMarketplaceCall(params: {
  listingId: string;
  endpoint?: string;
  paymentId?: string;
  success: boolean;
  latencyMs: number;
  consumerWallet?: string;
  settlementId?: string;
  transactionHash?: string | null;
}) {
  if (isPostgresConfigured()) {
    const pool = getPgPool()!;
    const existingRes = await pool.query(`${PG_LISTING_SELECT} where l.id::text = $1 limit 1`, [params.listingId]);
    if (existingRes.rows.length === 0) return null;
    const item = mapPgRowToListing(existingRes.rows[0]);

    if (params.success) {
      const grossAtomic = BigInt(item.atomicAmount);
      const feeAtomic = (grossAtomic * BigInt(MARKETPLACE_PLATFORM_FEE_PERCENT)) / 100n;
      const netAtomic = grossAtomic - feeAtomic;

      await pool.query(
        `update public.listings set
          calls_sold = calls_sold + 1,
          success_count = success_count + 1,
          total_latency_ms = total_latency_ms + $2,
          revenue_gross_atomic = (revenue_gross_atomic::bigint + $3)::text,
          platform_fee_atomic = (platform_fee_atomic::bigint + $4)::text,
          provider_earned_atomic = (provider_earned_atomic::bigint + $5)::text,
          updated_at = now()
        where id::text = $1`,
        [params.listingId, Math.max(0, Math.round(params.latencyMs)), grossAtomic.toString(), feeAtomic.toString(), netAtomic.toString()]
      );

      if (params.consumerWallet && params.settlementId) {
        const provRes = await pool.query(`select provider_id from public.listings where id::text = $1`, [params.listingId]);
        if (provRes.rows[0]) {
          await pool.query(
            `insert into public.payouts (
              provider_id, listing_id, payment_id, amount_atomic, fee_atomic, net_atomic,
              payout_wallet, consumer_wallet, settlement_id, transaction_hash, status
            ) values ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9, null, 'pending')
            on conflict (payment_id) do nothing`,
            [
              provRes.rows[0].provider_id,
              params.listingId,
              params.paymentId || params.settlementId,
              grossAtomic.toString(),
              feeAtomic.toString(),
              netAtomic.toString(),
              item.providerWallet.toLowerCase(),
              params.consumerWallet.toLowerCase(),
              params.settlementId,
            ]
          );
        }
      }
    } else {
      await pool.query(
        `update public.listings set fail_count = fail_count + 1, updated_at = now() where id::text = $1`,
        [params.listingId]
      );
    }

    if (params.paymentId) {
      pgRecordCall({
        paymentId: params.paymentId,
        listingId: params.listingId,
        endpoint: params.endpoint || `/api/marketplace/${item.providerId}/${item.pathSlug}`,
        status: params.success ? '200' : '502',
        latencyMs: params.latencyMs,
      }).catch(() => {});
    }

    const updatedRes = await pool.query(`${PG_LISTING_SELECT} where l.id::text = $1 limit 1`, [params.listingId]);
    return updatedRes.rows[0] ? mapPgRowToListing(updatedRes.rows[0]) : null;
  }

  return withLock(() => {
    const db = ensureJsonDb();
    const item = db.listings.find((l) => l.id === params.listingId);
    if (!item) return null;

    if (params.success) {
      item.callsSold += 1;
      item.successCount += 1;
      item.totalLatencyMs += params.latencyMs;

      const gross = item.priceUsdc;
      const fee = Number(((gross * MARKETPLACE_PLATFORM_FEE_PERCENT) / 100).toFixed(6));
      const net = Number((gross - fee).toFixed(6));

      item.revenueGrossUsdc = Number((item.revenueGrossUsdc + gross).toFixed(6));
      item.platformFeeUsdc = Number((item.platformFeeUsdc + fee).toFixed(6));
      item.providerEarnedUsdc = Number((item.providerEarnedUsdc + net).toFixed(6));

      if (params.consumerWallet && params.settlementId) {
        db.payouts.unshift({
          id: `pay_${crypto.randomBytes(6).toString('hex')}`,
          listingId: item.id,
          listingName: item.name,
          providerWallet: item.providerWallet,
          consumerWallet: params.consumerWallet,
          grossUsdc: gross,
          platformFeeUsdc: fee,
          netProviderUsdc: net,
          settlementId: params.settlementId,
          transactionHash: params.transactionHash || null,
          status: 'pending',
          createdAt: new Date().toISOString(),
        });
      }
    } else {
      item.failCount += 1;
    }

    item.updatedAt = new Date().toISOString();
    persistJsonSync(db);
    return item;
  });
}

export async function getProviderPayouts(providerWallet: string): Promise<MarketplacePayout[]> {
  if (isPostgresConfigured()) {
    const pool = getPgPool()!;
    const { rows } = await pool.query(
      `select po.*, l.name as listing_name
       from public.payouts po
       left join public.listings l on l.id = po.listing_id
       where lower(po.payout_wallet) = $1
       order by po.created_at desc
       limit 100`,
      [providerWallet.toLowerCase()]
    );
    return rows.map((r: any) => ({
      id: String(r.id),
      listingId: String(r.listing_id || ''),
      listingName: String(r.listing_name || 'Marketplace Endpoint'),
      providerWallet: String(r.payout_wallet),
      consumerWallet: String(r.consumer_wallet || ''),
      grossUsdc: atomicToUsdc(r.amount_atomic),
      platformFeeUsdc: atomicToUsdc(r.fee_atomic),
      netProviderUsdc: atomicToUsdc(r.net_atomic),
      settlementId: String(r.settlement_id || r.payment_id),
      transactionHash: r.transaction_hash ? String(r.transaction_hash) : null,
      status: r.status,
      createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    }));
  }

  const db = ensureJsonDb();
  const w = providerWallet.toLowerCase();
  return db.payouts.filter((p) => p.providerWallet.toLowerCase() === w).slice(0, 100);
}
