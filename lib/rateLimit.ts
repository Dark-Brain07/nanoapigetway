import { getPgPool, isPostgresConfigured } from './postgres';

interface RateWindow {
  count: number;
  resetAt: number;
}

const rateMap = new Map<string, RateWindow>();

/**
 * Synchronous in-memory rate limit (for Edge middleware / fallback).
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs = 60_000
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const current = rateMap.get(key);

  if (!current || current.resetAt <= now) {
    const resetAt = now + windowMs;
    rateMap.set(key, { count: 1, resetAt });
    if (rateMap.size > 5000) {
      const first = rateMap.keys().next().value;
      if (first) rateMap.delete(first);
    }
    return { allowed: true, remaining: Math.max(limit - 1, 0), resetAt };
  }

  if (current.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: current.resetAt };
  }

  current.count += 1;
  return { allowed: true, remaining: Math.max(limit - current.count, 0), resetAt: current.resetAt };
}

/**
 * Postgres-backed atomic rate limit for Node.js API routes.
 * Survives serverless cold starts; falls back to in-memory only if DATABASE_URL is absent.
 */
export async function checkRateLimitPersisted(
  key: string,
  limit: number,
  windowMs = 60_000
): Promise<{ allowed: boolean; remaining: number; resetAt: number; persisted: boolean }> {
  if (!isPostgresConfigured()) {
    return { ...checkRateLimit(key, limit, windowMs), persisted: false };
  }

  const pool = getPgPool()!;
  const newResetAt = new Date(Date.now() + windowMs).toISOString();

  const { rows } = await pool.query(
    `insert into public.rate_limits (rate_key, count, reset_at, updated_at)
     values ($1, 1, $2::timestamptz, now())
     on conflict (rate_key) do update set
       count = case
         when public.rate_limits.reset_at <= now() then 1
         else public.rate_limits.count + 1
       end,
       reset_at = case
         when public.rate_limits.reset_at <= now() then $2::timestamptz
         else public.rate_limits.reset_at
       end,
       updated_at = now()
     returning count, reset_at`,
    [key, newResetAt]
  );

  const count = Number(rows[0].count);
  const resetAtMs = new Date(rows[0].reset_at).getTime();
  const allowed = count <= limit;
  return {
    allowed,
    remaining: Math.max(limit - count, 0),
    resetAt: resetAtMs,
    persisted: true,
  };
}
