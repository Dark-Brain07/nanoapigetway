import { getPgPool, isPostgresConfigured } from './postgres';

export type QuotaProvider = 'goplus' | 'helius';

export const PROVIDER_DAILY_LIMITS: Record<QuotaProvider, number> = {
  goplus: 30_000,
  helius: 33_000,
};

interface DailyUsage {
  date: string;
  used: number;
  limit: number;
}

const usageMap: Record<QuotaProvider, DailyUsage> = {
  goplus: { date: '', used: 0, limit: PROVIDER_DAILY_LIMITS.goplus },
  helius: { date: '', used: 0, limit: PROVIDER_DAILY_LIMITS.helius },
};

export function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function getEntry(provider: QuotaProvider): DailyUsage {
  const today = todayUtcDate();
  const entry = usageMap[provider];
  if (entry.date !== today) {
    entry.date = today;
    entry.used = 0;
  }
  return entry;
}

export function canConsumeQuota(provider: QuotaProvider, units: number): boolean {
  const entry = getEntry(provider);
  return entry.used + units <= entry.limit;
}

export function consumeQuota(provider: QuotaProvider, units: number): void {
  const entry = getEntry(provider);
  entry.used += units;
}

export function getQuotaWarnings(): Array<{
  provider: string;
  used: number;
  limit: number;
  percent: number;
  warning: boolean;
}> {
  return (['goplus', 'helius'] as const).map((provider) => {
    const entry = getEntry(provider);
    const percent = Math.round((entry.used / entry.limit) * 100);
    return {
      provider,
      used: entry.used,
      limit: entry.limit,
      percent,
      warning: percent >= 80,
    };
  });
}

/**
 * Postgres-backed daily quota check (UTC date key).
 */
export async function canConsumeQuotaPersisted(
  provider: QuotaProvider,
  units: number
): Promise<boolean> {
  if (!isPostgresConfigured()) {
    return canConsumeQuota(provider, units);
  }

  try {
    const pool = getPgPool()!;
    const today = todayUtcDate();
    const limit = PROVIDER_DAILY_LIMITS[provider];

    const { rows } = await pool.query(
      `select used_units, daily_limit
       from public.provider_quotas
       where provider = $1 and usage_date = $2::date`,
      [provider, today]
    );

    if (rows.length === 0) return units <= limit;
    return Number(rows[0].used_units) + units <= Number(rows[0].daily_limit);
  } catch (err) {
    console.warn('[Quota] Postgres check failed, falling back to in-memory:', err);
    return canConsumeQuota(provider, units);
  }
}

/**
 * Postgres-backed atomic daily quota increment (UTC date key).
 */
export async function consumeQuotaPersisted(
  provider: QuotaProvider,
  units: number
): Promise<{ used: number; limit: number }> {
  consumeQuota(provider, units);

  if (!isPostgresConfigured()) {
    const entry = getEntry(provider);
    return { used: entry.used, limit: entry.limit };
  }

  const pool = getPgPool()!;
  const today = todayUtcDate();
  const limit = PROVIDER_DAILY_LIMITS[provider];

  const { rows } = await pool.query(
    `insert into public.provider_quotas (provider, usage_date, used_units, daily_limit, updated_at)
     values ($1, $2::date, $3, $4, now())
     on conflict (provider, usage_date) do update set
       used_units = public.provider_quotas.used_units + $3,
       updated_at = now()
     returning used_units, daily_limit`,
    [provider, today, units, limit]
  );

  return {
    used: Number(rows[0].used_units),
    limit: Number(rows[0].daily_limit),
  };
}

/**
 * Reads persisted daily quota usage from Supabase Postgres for /api/status (with 80% warning threshold).
 */
export async function getQuotaWarningsPersisted(): Promise<
  Array<{
    provider: string;
    used: number;
    limit: number;
    percent: number;
    warning: boolean;
    persisted: boolean;
  }>
> {
  if (!isPostgresConfigured()) {
    return getQuotaWarnings().map((q) => ({ ...q, persisted: false }));
  }

  const pool = getPgPool()!;
  const today = todayUtcDate();
  const { rows } = await pool.query(
    `select provider, used_units, daily_limit
     from public.provider_quotas
     where usage_date = $1::date`,
    [today]
  );

  const byProvider = new Map<string, { used: number; limit: number }>();
  for (const r of rows) {
    byProvider.set(String(r.provider), {
      used: Number(r.used_units),
      limit: Number(r.daily_limit),
    });
  }

  return (['goplus', 'helius'] as const).map((provider) => {
    const rec = byProvider.get(provider) || { used: 0, limit: PROVIDER_DAILY_LIMITS[provider] };
    const percent = Math.round((rec.used / rec.limit) * 100);
    return {
      provider,
      used: rec.used,
      limit: rec.limit,
      percent,
      warning: percent >= 80,
      persisted: true,
    };
  });
}
