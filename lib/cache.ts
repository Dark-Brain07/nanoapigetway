interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const cacheStore = new Map<string, CacheEntry<unknown>>();

/**
 * Returns a cached value if present and unexpired; otherwise computes and caches it.
 */
export async function getOrSetCache<T>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>
): Promise<{ data: T; cached: boolean }> {
  const now = Date.now();
  const existing = cacheStore.get(key) as CacheEntry<T> | undefined;
  if (existing && existing.expiresAt > now) {
    return { data: existing.value, cached: true };
  }

  const data = await fetcher();
  cacheStore.set(key, {
    value: data,
    expiresAt: now + ttlSeconds * 1000,
  });

  // Bound map size to prevent unbounded memory growth
  if (cacheStore.size > 500) {
    const firstKey = cacheStore.keys().next().value;
    if (firstKey) cacheStore.delete(firstKey);
  }

  return { data, cached: false };
}
