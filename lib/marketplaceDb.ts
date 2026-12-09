import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { MARKETPLACE_PLATFORM_FEE_PERCENT, MarketplaceCategory } from './marketplaceConfig';

export type ListingStatus = 'live' | 'paused' | 'flagged' | 'rejected';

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
  encryptedSecret?: string | null;
  secretHeaderName?: string | null;
  secretLast4?: string | null;
  status: ListingStatus;
  reportsCount: number;
  callsSold: number;
  successCount: number;
  failCount: number;
  totalLatencyMs: number;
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
  hasSecret: boolean;
  secretLast4: string | null;
  status: ListingStatus;
  reportsCount: number;
  callsSold: number;
  successRate: number | null;
  avgLatencyMs: number | null;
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
  createdAt: string;
}

interface MarketplaceSchema {
  listings: MarketplaceListing[];
  payouts: MarketplacePayout[];
}

const DB_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DB_DIR, 'marketplace_db.json');

let memoryDb: MarketplaceSchema | null = null;
let writeLock: Promise<void> = Promise.resolve();

function ensureDb(): MarketplaceSchema {
  if (memoryDb) return memoryDb;
  try {
    if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')) as MarketplaceSchema;
      memoryDb = {
        listings: parsed.listings || [],
        payouts: parsed.payouts || [],
      };
      return memoryDb;
    }
  } catch (err) {
    console.warn('[MarketplaceDB] Failed to load, initializing empty:', err);
  }
  memoryDb = { listings: [], payouts: [] };
  persistSync(memoryDb);
  return memoryDb;
}

function persistSync(data: MarketplaceSchema) {
  try {
    if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
    const tmp = `${DB_FILE}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('[MarketplaceDB] Failed to persist:', err);
  }
}

async function withLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const prev = writeLock;
  let release: () => void;
  writeLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release!();
  }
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
    hasSecret: Boolean(l.encryptedSecret),
    secretLast4: l.secretLast4 || null,
    status: l.status,
    reportsCount: l.reportsCount,
    callsSold: l.callsSold,
    successRate,
    avgLatencyMs,
    revenueGrossUsdc: l.revenueGrossUsdc,
    providerEarnedUsdc: l.providerEarnedUsdc,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
  };
}

export async function getMarketplaceListings(filter?: {
  status?: ListingStatus;
  category?: string;
  search?: string;
  maxPrice?: number;
  providerWallet?: string;
}): Promise<MarketplaceListing[]> {
  const db = ensureDb();
  let list = db.listings;
  if (filter?.status) {
    list = list.filter((l) => l.status === filter.status);
  }
  if (filter?.category && filter.category !== 'All') {
    list = list.filter((l) => l.category === filter.category);
  }
  if (filter?.maxPrice !== undefined && !isNaN(filter.maxPrice)) {
    list = list.filter((l) => l.priceUsdc <= filter.maxPrice!);
  }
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
  const db = ensureDb();
  return (
    db.listings.find(
      (l) => l.providerId === providerId && l.pathSlug === pathSlug
    ) || null
  );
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
  >
): Promise<MarketplaceListing> {
  return withLock(() => {
    const db = ensureDb();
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
    persistSync(db);
    return listing;
  });
}

export async function updateMarketplaceListing(
  id: string,
  updater: (l: MarketplaceListing) => void
): Promise<MarketplaceListing | null> {
  return withLock(() => {
    const db = ensureDb();
    const item = db.listings.find((l) => l.id === id);
    if (!item) return null;
    updater(item);
    item.updatedAt = new Date().toISOString();
    persistSync(db);
    return item;
  });
}

export async function deleteMarketplaceListing(id: string, providerWallet: string): Promise<boolean> {
  return withLock(() => {
    const db = ensureDb();
    const idx = db.listings.findIndex(
      (l) => l.id === id && l.providerWallet.toLowerCase() === providerWallet.toLowerCase()
    );
    if (idx === -1) return false;
    db.listings.splice(idx, 1);
    persistSync(db);
    return true;
  });
}

export async function recordMarketplaceCall(params: {
  listingId: string;
  success: boolean;
  latencyMs: number;
  consumerWallet?: string;
  settlementId?: string;
  transactionHash?: string | null;
}) {
  return withLock(() => {
    const db = ensureDb();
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
          createdAt: new Date().toISOString(),
        });
      }
    } else {
      item.failCount += 1;
    }

    item.updatedAt = new Date().toISOString();
    persistSync(db);
    return item;
  });
}

export async function getProviderPayouts(providerWallet: string): Promise<MarketplacePayout[]> {
  const db = ensureDb();
  const w = providerWallet.toLowerCase();
  return db.payouts.filter((p) => p.providerWallet.toLowerCase() === w).slice(0, 100);
}
