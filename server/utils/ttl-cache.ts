export interface TtlCacheOptions {
  ttlMs: number
  maxEntries?: number
}

interface TtlCacheEntry<T> {
  value: T
  expiresAt: number
}

/** Small process-local cache with per-entry expiry. See createRateLimiter for the same "one process
 *  is enough for this MVP" tradeoff — a multi-instance deployment would need a shared store instead. */
export function createTtlCache<T>(options: TtlCacheOptions) {
  const maxEntries = options.maxEntries ?? 500
  const entries = new Map<string, TtlCacheEntry<T>>()

  return {
    get(key: string, now = Date.now()): T | undefined {
      const entry = entries.get(key)
      if (!entry) return undefined
      if (entry.expiresAt <= now) {
        entries.delete(key)
        return undefined
      }
      return entry.value
    },
    set(key: string, value: T, now = Date.now()): void {
      if (entries.size >= maxEntries && !entries.has(key)) {
        const oldestKey = entries.keys().next().value
        if (typeof oldestKey === 'string') entries.delete(oldestKey)
      }
      entries.set(key, { value, expiresAt: now + options.ttlMs })
    },
  }
}
