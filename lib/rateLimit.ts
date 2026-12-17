interface RateWindow {
  count: number;
  resetAt: number;
}

const rateMap = new Map<string, RateWindow>();

/**
 * Synchronous in-memory rate limit (Edge-compatible for middleware.ts).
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
