import { createError, getQuery } from 'h3'

interface TwelveDataQuote {
  close?: string
  datetime?: string
  status?: string
  message?: string
}

function parseDataDate(value: unknown): string | null {
  if (typeof value !== 'string') return null

  const date = value.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null

  const [year, month, day] = date.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
    ? date
    : null
}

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
  if (!config.twelveDataApiKey) {
    throw createError({
      statusCode: 503,
      statusMessage: '尚未設定行情資料 API 金鑰',
    })
  }

  const symbols = parseSymbols(getQuery(event).symbols)
  if (symbols.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: '缺少有效的股票代號',
    })
  }

  const results = await Promise.all(symbols.map(async ({ market, symbol }) => {
    const key = `${market}:${symbol}`

    try {
      const params = new URLSearchParams({
        apikey: config.twelveDataApiKey,
        symbol,
      })
      if (market === 'TW') params.set('exchange', 'TWSE')

      const quote = await $fetch<TwelveDataQuote>(
        `https://api.twelvedata.com/quote?${params.toString()}`,
      )
      const price = Number(quote.close)

      if (quote.status === 'error' || !Number.isFinite(price) || price <= 0) {
        return { key, price: null }
      }

      return { key, price, dataDate: parseDataDate(quote.datetime) }
    } catch {
      return { key, price: null }
    }
  }))

  return {
    prices: Object.fromEntries(
      results
        .filter((result): result is { key: string; price: number } => result.price !== null)
        .map((result) => [result.key, result.price]),
    ),
    dataDates: Object.fromEntries(
      results
        .filter((result): result is { key: string; price: number; dataDate: string } => result.price !== null && result.dataDate !== null)
        .map((result) => [result.key, result.dataDate]),
    ),
    failed: results.filter((result) => result.price === null).map((result) => result.key),
    fetchedAt: new Date().toISOString(),
  }
})
