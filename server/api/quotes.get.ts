import { createError, getQuery, getRequestIP, setResponseHeader } from 'h3'
import { fetchMarketQuotes, hasCompleteQuoteData } from '../utils/quotes'
import { createRateLimiter } from '../utils/rate-limit'

// ponytail: process-local protection fits this personal MVP; use shared storage before multi-instance deployment.
const quoteRateLimiter = createRateLimiter({ maxRequests: 30, windowMs: 60_000 })

function parseSymbols(value: unknown): Array<{ market: 'TW' | 'US'; symbol: string }> {
  if (typeof value !== 'string') return []

  return value
    .split(',')
    .slice(0, 20)
    .map((item) => {
      const [market, symbol] = item.split(':')
      return {
        market: market === 'TW' || market === 'US' ? market : '',
        symbol: (symbol ?? '').trim().toUpperCase(),
      }
    })
    .filter(({ market, symbol }) => market && /^[A-Z0-9.-]{1,20}$/.test(symbol)) as Array<{
    market: 'TW' | 'US'
    symbol: string
  }>
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const rateLimit = quoteRateLimiter.check(getRequestIP(event) ?? 'unknown')
  if (!rateLimit.allowed) {
    setResponseHeader(event, 'Retry-After', String(rateLimit.retryAfterSeconds))
    throw createError({
      statusCode: 429,
      statusMessage: '行情請求過於頻繁，請稍後再試',
    })
  }

  const symbols = parseSymbols(getQuery(event).symbols)
  if (symbols.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '缺少有效的股票代號',
    })
  }

  const results = await fetchMarketQuotes(symbols, {
    fugleApiKey: config.fugleApiKey,
    finmindToken: config.finmindToken,
    alphaVantageApiKey: config.alphaVantageApiKey,
    fredApiKey: config.fredApiKey,
  })

  const completeResults = results.filter(hasCompleteQuoteData)

  return {
    prices: Object.fromEntries(
      completeResults.map((result) => [result.key, result.price]),
    ),
    dataDates: Object.fromEntries(
      completeResults.map((result) => [result.key, result.dataDate]),
    ),
    sources: Object.fromEntries(
      completeResults.map((result) => [result.key, result.source]),
    ),
    failed: results.filter((result) => !hasCompleteQuoteData(result)).map((result) => result.key),
    fetchedAt: new Date().toISOString(),
  }
})
