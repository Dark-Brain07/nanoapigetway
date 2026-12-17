import { getPgPool, isPostgresConfigured } from './postgres';
import { checkRateLimit } from './rateLimit';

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
  return {
    allowed: count <= limit,
    remaining: Math.max(limit - count, 0),
    resetAt: resetAtMs,
    persisted: true,
  };
}
