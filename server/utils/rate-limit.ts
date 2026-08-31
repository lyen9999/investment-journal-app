export interface RateLimitOptions {
  maxRequests: number
  windowMs: number
  maxKeys?: number
}

export interface RateLimitResult {
  allowed: boolean
  retryAfterSeconds: number
}

interface RateLimitBucket {
  startedAt: number
  count: number
}

export function createRateLimiter(options: RateLimitOptions) {
  const maxKeys = options.maxKeys ?? 10_000
  const buckets = new Map<string, RateLimitBucket>()

  return {
    check(key: string, now = Date.now()): RateLimitResult {
      const normalizedKey = key.trim() || 'unknown'
      const current = buckets.get(normalizedKey)
      const elapsed = current ? now - current.startedAt : options.windowMs

      if (current && elapsed < options.windowMs) {
        current.count += 1
        if (current.count > options.maxRequests) {
          return {
            allowed: false,
            retryAfterSeconds: Math.max(1, Math.ceil((options.windowMs - elapsed) / 1_000)),
          }
        }
        return { allowed: true, retryAfterSeconds: 0 }
      }

      if (buckets.size >= maxKeys) {
        const oldestKey = buckets.keys().next().value
        if (typeof oldestKey === 'string') buckets.delete(oldestKey)
      }
      buckets.set(normalizedKey, { startedAt: now, count: 1 })
      return { allowed: true, retryAfterSeconds: 0 }
    },
  }
}
