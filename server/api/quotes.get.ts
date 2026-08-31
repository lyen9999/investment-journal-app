import { createError, getQuery } from 'h3'
import { fetchMarketQuotes } from '../utils/quotes'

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

  return {
    prices: Object.fromEntries(
      results
        .filter((result): result is { key: string; price: number } => result.price !== null)
        .map((result) => [result.key, result.price]),
    ),
    dataDates: Object.fromEntries(
      results
        .filter((result): result is { key: string; price: number; dataDate: string; source?: string } => result.price !== null && result.dataDate !== null)
        .map((result) => [result.key, result.dataDate]),
    ),
    sources: Object.fromEntries(
      results
        .filter((result): result is { key: string; price: number; dataDate: string | null; source: string } => result.price !== null && Boolean(result.source))
        .map((result) => [result.key, result.source]),
    ),
    failed: results.filter((result) => result.price === null).map((result) => result.key),
    fetchedAt: new Date().toISOString(),
  }
})
