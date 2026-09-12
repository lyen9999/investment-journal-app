import { quoteSourceLabel } from '../../app/utils/quote-sources.ts'
import { parseDataDate } from './quotes.ts'
import type { TechnicalBar, TechnicalMarket, TechnicalRange } from '../../app/utils/technical-analysis.ts'

export interface HistoricalTechnicalRequest {
  market: TechnicalMarket
  symbol: string
  range: TechnicalRange
}

export interface HistoricalTechnicalSeries {
  key: string
  market: TechnicalMarket
  symbol: string
  bars: TechnicalBar[]
  source: string
  dataDate: string
}

export interface HistoricalTechnicalConfig {
  finmindToken?: string
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      timestamp?: number[]
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>
          high?: Array<number | null>
          low?: Array<number | null>
          close?: Array<number | null>
          volume?: Array<number | null>
        }>
      }
    } | null>
  }
}

interface FinMindResponse {
  data?: Array<{
    date?: string
    open?: number | string
    max?: number | string
    min?: number | string
    close?: number | string
    Trading_Volume?: number | string
  }>
}

const REQUEST_TIMEOUT = 10_000

export async function fetchHistoricalTechnicalSeries(
  request: HistoricalTechnicalRequest,
  config: HistoricalTechnicalConfig = {},
): Promise<HistoricalTechnicalSeries | null> {
  const yahooSeries = await fetchYahooSeries(request)
  if (yahooSeries) return yahooSeries
  if (request.market !== 'TW') return null
  return await fetchFinMindSeries(request, config.finmindToken)
}

async function fetchYahooSeries(request: HistoricalTechnicalRequest): Promise<HistoricalTechnicalSeries | null> {
  const params = new URLSearchParams({
    range: request.range,
    interval: '1d',
    includePrePost: 'false',
    events: 'div,splits',
  })

  for (const yahooSymbol of yahooSymbols(request.market, request.symbol)) {
    try {
      const response = await $fetch<YahooChartResponse>(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?${params.toString()}`,
        { timeout: REQUEST_TIMEOUT },
      )
      const result = response.chart?.result?.[0]
      const bars = toYahooBars(result?.timestamp, result?.indicators?.quote?.[0])
      if (bars.length === 0) continue

      return {
        key: `${request.market}:${request.symbol}`,
        market: request.market,
        symbol: request.symbol,
        bars,
        source: quoteSourceLabel('yahoo'),
        dataDate: bars[bars.length - 1]!.date,
      }
    } catch {
      // Try the next listing or Taiwan fallback.
    }
  }

  return null
}

async function fetchFinMindSeries(
  request: HistoricalTechnicalRequest,
  token: string | undefined,
): Promise<HistoricalTechnicalSeries | null> {
  try {
    const params = new URLSearchParams({
      dataset: 'TaiwanStockPrice',
      data_id: request.symbol,
      start_date: dateDaysAgo(rangeDays(request.range)),
      end_date: new Date().toISOString().slice(0, 10),
    })
    if (token) params.set('token', token)

    const response = await $fetch<FinMindResponse>(
      `https://api.finmindtrade.com/api/v4/data?${params.toString()}`,
      { timeout: REQUEST_TIMEOUT },
    )
    const bars = toFinMindBars(response.data)
    if (bars.length === 0) return null

    return {
      key: `${request.market}:${request.symbol}`,
      market: request.market,
      symbol: request.symbol,
      bars,
      source: quoteSourceLabel('finmind'),
      dataDate: bars[bars.length - 1]!.date,
    }
  } catch {
    return null
  }
}

function toYahooBars(
  timestamps: number[] | undefined,
  quote: {
    open?: Array<number | null>
    high?: Array<number | null>
    low?: Array<number | null>
    close?: Array<number | null>
    volume?: Array<number | null>
  } | undefined,
): TechnicalBar[] {
  if (!timestamps || !quote) return []
  const bars: TechnicalBar[] = []

  timestamps.forEach((timestamp, index) => {
    const date = parseDataDate(new Date(timestamp * 1000).toISOString())
    const open = positiveNumber(quote.open?.[index])
    const high = positiveNumber(quote.high?.[index])
    const low = positiveNumber(quote.low?.[index])
    const close = positiveNumber(quote.close?.[index])
    if (!date || open === null || high === null || low === null || close === null) return

    bars.push({
      date,
      open,
      high,
      low,
      close,
      volume: nonNegativeNumber(quote.volume?.[index]),
    })
  })

  return uniqueSortedBars(bars)
}

function toFinMindBars(rows: FinMindResponse['data']): TechnicalBar[] {
  const bars: TechnicalBar[] = []
  for (const row of rows ?? []) {
    const date = parseDataDate(row.date)
    const open = positiveNumber(row.open)
    const high = positiveNumber(row.max)
    const low = positiveNumber(row.min)
    const close = positiveNumber(row.close)
    if (!date || open === null || high === null || low === null || close === null) continue
    bars.push({
      date,
      open,
      high,
      low,
      close,
      volume: nonNegativeNumber(row.Trading_Volume),
    })
  }
  return uniqueSortedBars(bars)
}

function uniqueSortedBars(bars: TechnicalBar[]): TechnicalBar[] {
  return [...new Map(bars.map((bar) => [bar.date, bar])).values()]
    .sort((left, right) => left.date.localeCompare(right.date))
}

function yahooSymbols(market: TechnicalMarket, symbol: string): string[] {
  if (market === 'US' || /\.(TW|TWO)$/i.test(symbol)) return [symbol]
  return [`${symbol}.TW`, `${symbol}.TWO`]
}

function positiveNumber(value: unknown): number | null {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : null
}

function nonNegativeNumber(value: unknown): number | null {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : null
}

function rangeDays(range: TechnicalRange): number {
  return range === '6mo' ? 190 : range === '1y' ? 380 : range === '3y' ? 1_100 : 1_900
}

function dateDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}
