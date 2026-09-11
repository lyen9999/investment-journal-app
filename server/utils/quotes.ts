import {
  createDefaultQuoteSourcePreferences,
  quoteSourceLabel,
  sourceOrderForMarket,
} from '../../app/utils/quote-sources.ts'
import type { QuoteMarket, QuoteSourceKey, QuoteSourcePreferences } from '../../app/utils/quote-sources.ts'

type Market = QuoteMarket

export interface QuoteRequest {
  market: Market
  symbol: string
}

export interface QuoteConfig {
  fugleApiKey?: string
  finmindToken?: string
  alphaVantageApiKey?: string
  fredApiKey?: string
}

export interface MarketQuoteResult {
  key: string
  price: number | null
  dataDate: string | null
  source?: string
  sourceKey?: QuoteSourceKey
}

export function hasCompleteQuoteData(
  result: MarketQuoteResult,
): result is MarketQuoteResult & { price: number; dataDate: string; source: string } {
  return result.price !== null && result.dataDate !== null && Boolean(result.source)
}

interface Quote {
  price: number
  dataDate: string | null
  source: string
  sourceKey: QuoteSourceKey
}

interface FugleQuote {
  date?: string
  previousClose?: number
  closePrice?: number
  lastPrice?: number
  lastUpdated?: number
}

interface FinMindRow {
  date?: string
  close?: number | string
}

interface FinMindResponse {
  data?: FinMindRow[]
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number
        regularMarketTime?: number
      }
      timestamp?: number[]
      indicators?: {
        quote?: Array<{ close?: Array<number | null> }>
      }
    } | null>
  }
}

interface TwseRow {
  Code?: string
  ClosingPrice?: number | string
  Date?: string
}

interface AlphaVantageResponse {
  'Global Quote'?: {
    '05. price'?: string
    '07. latest trading day'?: string
  }
}

interface FredResponse {
  observations?: Array<{
    date?: string
    value?: string
  }>
}

const REQUEST_TIMEOUT = 8_000

const FRED_SERIES_BY_SYMBOL: Record<string, string> = {
  SP500: 'SP500',
  NASDAQCOM: 'NASDAQCOM',
  DJIA: 'DJIA',
  VIXCLS: 'VIXCLS',
}

export function parseDataDate(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null

  const text = String(value).trim()
  let year: number
  let month: number
  let day: number
  const separated = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(text)

  if (separated) {
    year = Number(separated[1])
    month = Number(separated[2])
    day = Number(separated[3])
  } else if (/^\d{8}$/.test(text)) {
    year = Number(text.slice(0, 4))
    month = Number(text.slice(4, 6))
    day = Number(text.slice(6, 8))
  } else if (/^\d{7}$/.test(text)) {
    year = Number(text.slice(0, 3)) + 1911
    month = Number(text.slice(3, 5))
    day = Number(text.slice(5, 7))
  } else {
    return null
  }

  const parsed = new Date(Date.UTC(year, month - 1, day))
  return parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
    ? `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`
    : null
}

export function parsePrice(value: unknown): number | null {
  if (value === null || value === undefined) return null

  const price = Number(String(value).replaceAll(',', '').trim())
  return Number.isFinite(price) && price > 0 ? price : null
}

function dateDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

function dateFromUnix(value: unknown): string | null {
  const timestamp = Number(value)
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null
  return parseDataDate(new Date(timestamp * 1000).toISOString())
}

async function fetchFugle(symbol: string, apiKey: string | undefined): Promise<Quote | null> {
  if (!apiKey) return null

  try {
    const quote = await $fetch<FugleQuote>(
      `https://api.fugle.tw/marketdata/v1.0/stock/intraday/quote/${encodeURIComponent(symbol)}`,
      { headers: { 'X-API-KEY': apiKey }, timeout: REQUEST_TIMEOUT },
    )
    const price = parsePrice(quote.lastPrice) ?? parsePrice(quote.closePrice) ?? parsePrice(quote.previousClose)
    if (price === null) return null

    return {
      price,
      dataDate: parseDataDate(quote.date) ?? dateFromUnix(Number(quote.lastUpdated) / 1_000_000),
      source: quoteSourceLabel('fugle'),
      sourceKey: 'fugle',
    }
  } catch {
    return null
  }
}

async function fetchFinMind(symbol: string, token: string | undefined): Promise<Quote | null> {
  try {
    const params = new URLSearchParams({
      dataset: 'TaiwanStockPrice',
      data_id: symbol,
      start_date: dateDaysAgo(30),
    })
    if (token) params.set('token', token)

    const response = await $fetch<FinMindResponse>(
      `https://api.finmindtrade.com/api/v4/data?${params.toString()}`,
      { timeout: REQUEST_TIMEOUT },
    )
    const row = (response.data ?? [])
      .filter((item) => parsePrice(item.close) !== null)
      .sort((left, right) => String(right.date).localeCompare(String(left.date)))[0]
    const price = parsePrice(row?.close)
    if (price === null) return null

    return {
      price,
      dataDate: parseDataDate(row?.date),
      source: quoteSourceLabel('finmind'),
      sourceKey: 'finmind',
    }
  } catch {
    return null
  }
}

function yahooSymbols(market: Market, symbol: string): string[] {
  if (market === 'US' || /\.(TW|TWO)$/i.test(symbol)) return [symbol]
  return [`${symbol}.TW`, `${symbol}.TWO`]
}

async function fetchYahoo(market: Market, symbol: string): Promise<Quote | null> {
  const params = new URLSearchParams({
    range: '5d',
    interval: '1d',
    includePrePost: 'false',
    events: 'div,splits',
  })

  for (const yahooSymbol of yahooSymbols(market, symbol)) {
    try {
      const response = await $fetch<YahooChartResponse>(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?${params.toString()}`,
        { timeout: REQUEST_TIMEOUT },
      )
      const result = response.chart?.result?.[0]
      if (!result) continue

      const closes = result.indicators?.quote?.[0]?.close ?? []
      let latestClose: number | null = null
      let latestIndex = -1
      closes.forEach((value, index) => {
        const price = parsePrice(value)
        if (price !== null) {
          latestClose = price
          latestIndex = index
        }
      })

      const price = parsePrice(result.meta?.regularMarketPrice) ?? latestClose
      if (price === null) continue

      return {
        price,
        dataDate: dateFromUnix(result.meta?.regularMarketTime) ?? dateFromUnix(result.timestamp?.[latestIndex]),
        source: quoteSourceLabel('yahoo'),
        sourceKey: 'yahoo',
      }
    } catch {
      // Try the next Yahoo listing or the next provider.
    }
  }

  return null
}

async function fetchTwseRows(): Promise<TwseRow[]> {
  try {
    const response = await $fetch<unknown>(
      'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL',
      { timeout: REQUEST_TIMEOUT },
    )
    return Array.isArray(response) ? response as TwseRow[] : []
  } catch {
    return []
  }
}

async function fetchTwse(symbol: string, rowsPromise: Promise<TwseRow[]>): Promise<Quote | null> {
  const rows = await rowsPromise
  const row = rows.find((item) => String(item.Code ?? '').trim() === symbol)
  const price = parsePrice(row?.ClosingPrice)
  if (price === null) return null

  return {
    price,
    dataDate: parseDataDate(row?.Date),
    source: quoteSourceLabel('twse'),
    sourceKey: 'twse',
  }
}

async function fetchAlphaVantage(symbol: string, apiKey: string | undefined): Promise<Quote | null> {
  if (!apiKey) return null

  try {
    const params = new URLSearchParams({
      function: 'GLOBAL_QUOTE',
      symbol,
      apikey: apiKey,
    })
    const response = await $fetch<AlphaVantageResponse>(
      `https://www.alphavantage.co/query?${params.toString()}`,
      { timeout: REQUEST_TIMEOUT },
    )
    const quote = response['Global Quote']
    const price = parsePrice(quote?.['05. price'])
    if (price === null) return null

    return {
      price,
      dataDate: parseDataDate(quote?.['07. latest trading day']),
      source: quoteSourceLabel('alphaVantage'),
      sourceKey: 'alphaVantage',
    }
  } catch {
    return null
  }
}

async function fetchFred(symbol: string, apiKey: string | undefined): Promise<Quote | null> {
  const seriesId = FRED_SERIES_BY_SYMBOL[symbol]
  if (!apiKey || !seriesId) return null

  try {
    const params = new URLSearchParams({
      series_id: seriesId,
      api_key: apiKey,
      file_type: 'json',
      observation_start: dateDaysAgo(30),
      sort_order: 'desc',
      limit: '1',
    })
    const response = await $fetch<FredResponse>(
      `https://api.stlouisfed.org/fred/series/observations?${params.toString()}`,
      { timeout: REQUEST_TIMEOUT },
    )
    const observation = (response.observations ?? [])
      .map((item) => ({ ...item, price: parsePrice(item.value) }))
      .find((item) => item.price !== null)
    if (!observation || observation.price === null) return null

    return {
      price: observation.price,
      dataDate: parseDataDate(observation.date),
      source: quoteSourceLabel('fred'),
      sourceKey: 'fred',
    }
  } catch {
    return null
  }
}

export async function fetchMarketQuotes(
  requests: QuoteRequest[],
  config: QuoteConfig,
  preferences: Partial<QuoteSourcePreferences> | null = createDefaultQuoteSourcePreferences(),
): Promise<MarketQuoteResult[]> {
  // ponytail: one request per symbol keeps fallback order clear; batch providers if rate limits become a real issue.
  let twseRowsPromise: Promise<TwseRow[]> | null = null

  return Promise.all(requests.map(async ({ market, symbol }) => {
    const key = `${market}:${symbol}`
    let incompleteQuote: Quote | null = null
    const providers = sourceOrderForMarket(market, preferences)

    for (const provider of providers) {
      const quote = provider === 'fugle'
        ? await fetchFugle(symbol, config.fugleApiKey)
        : provider === 'finmind'
          ? await fetchFinMind(symbol, config.finmindToken)
          : provider === 'yahoo'
            ? await fetchYahoo(market, symbol)
            : provider === 'twse'
              ? await fetchTwse(symbol, twseRowsPromise ??= fetchTwseRows())
              : provider === 'alphaVantage'
                ? await fetchAlphaVantage(symbol, config.alphaVantageApiKey)
                : await fetchFred(symbol, config.fredApiKey)

      if (quote) {
        if (quote.dataDate !== null) return { key, ...quote }
        incompleteQuote ??= quote
      }
    }

    return incompleteQuote
      ? { key, ...incompleteQuote }
      : { key, price: null, dataDate: null }
  }))
}
