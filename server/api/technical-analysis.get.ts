import { createError, getQuery, getRequestIP, setResponseHeader } from 'h3'
import { parseTechnicalSymbol, type TechnicalRange } from '../../app/utils/technical-analysis'
import {
  fetchHistoricalTechnicalSeries,
  type HistoricalTechnicalRequest,
} from '../utils/technical-analysis'
import { createRateLimiter } from '../utils/rate-limit'

// ponytail: process-local protection fits this personal MVP; use shared storage before multi-instance deployment.
const technicalRateLimiter = createRateLimiter({ maxRequests: 20, windowMs: 60_000 })
const ranges: readonly TechnicalRange[] = ['6mo', '1y', '3y', '5y']

function parseRange(value: unknown): TechnicalRange | null {
  return typeof value === 'string' && ranges.includes(value as TechnicalRange)
    ? value as TechnicalRange
    : null
}

function parseRequests(value: unknown, range: TechnicalRange): HistoricalTechnicalRequest[] {
  if (typeof value !== 'string') return []
  const seen = new Set<string>()

  return value
    .split(',')
    .map((item) => {
      const [market, symbol] = item.split(':')
      const parsed = parseTechnicalSymbol(market, symbol)
      return parsed ? { ...parsed, range } : null
    })
    .filter((request): request is HistoricalTechnicalRequest => {
      if (!request || seen.has(request.key)) return false
      seen.add(request.key)
      return true
    })
    .slice(0, 3)
}

export default defineEventHandler(async (event) => {
  const rateLimit = technicalRateLimiter.check(getRequestIP(event) ?? 'unknown')
  if (!rateLimit.allowed) {
    setResponseHeader(event, 'Retry-After', String(rateLimit.retryAfterSeconds))
    throw createError({
      statusCode: 429,
      statusMessage: '技術分析請求過於頻繁，請稍後再試',
    })
  }

  const query = getQuery(event)
  const range = parseRange(query.range) ?? '1y'
  const requests = parseRequests(query.symbols, range)
  if (requests.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '缺少有效的技術分析標的',
    })
  }

  const config = useRuntimeConfig(event)
  const resolved = await Promise.all(requests.map((request) => fetchHistoricalTechnicalSeries(request, {
    finmindToken: config.finmindToken,
  })))
  const series = resolved.filter((item): item is NonNullable<typeof item> => Boolean(item))
  const availableKeys = new Set(series.map((item) => item.key))

  return {
    range,
    series,
    failed: requests.filter((request) => !availableKeys.has(request.key)).map((request) => request.key),
    fetchedAt: new Date().toISOString(),
  }
})
