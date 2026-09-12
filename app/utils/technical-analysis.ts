export type TechnicalMarket = 'TW' | 'US'
export type TechnicalTimeframe = 'day' | 'week' | 'month'
export type TechnicalRange = '6mo' | '1y' | '3y' | '5y'

export interface TechnicalSymbol {
  market: TechnicalMarket
  symbol: string
  key: string
}

export interface TechnicalBar {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number | null
}

export interface TechnicalSeries {
  key: string
  symbol: string
  market: TechnicalMarket
  bars: TechnicalBar[]
  source: string
  dataDate: string
}

export interface TechnicalIndicatorVisibility {
  ma5: boolean
  ma20: boolean
  ma60: boolean
  bollinger: boolean
  rsi: boolean
  macd: boolean
  volume: boolean
}

export interface TechnicalSeriesPoint {
  key: string
  symbol: string
  market: TechnicalMarket
  values: Array<number | null>
}

export interface NormalizedTechnicalComparison {
  dates: string[]
  series: TechnicalSeriesPoint[]
}

export interface TechnicalIndicators {
  ma5: Array<number | null>
  ma20: Array<number | null>
  ma60: Array<number | null>
  bollinger: {
    upper: Array<number | null>
    middle: Array<number | null>
    lower: Array<number | null>
  }
  rsi: Array<number | null>
  macd: {
    macd: Array<number | null>
    signal: Array<number | null>
    histogram: Array<number | null>
  }
}

export function parseTechnicalSymbol(market: unknown, symbol: unknown): TechnicalSymbol | null {
  const normalizedMarket = typeof market === 'string' ? market.trim().toUpperCase() : ''
  const normalizedSymbol = typeof symbol === 'string' ? symbol.trim().toUpperCase() : ''
  if ((normalizedMarket !== 'TW' && normalizedMarket !== 'US') || !/^[A-Z0-9.-]{1,20}$/.test(normalizedSymbol)) {
    return null
  }

  return {
    market: normalizedMarket,
    symbol: normalizedSymbol,
    key: `${normalizedMarket}:${normalizedSymbol}`,
  }
}

export function aggregateTechnicalBars(bars: TechnicalBar[], timeframe: TechnicalTimeframe): TechnicalBar[] {
  if (timeframe === 'day') return [...bars].sort((left, right) => left.date.localeCompare(right.date))

  const groups = new Map<string, TechnicalBar[]>()
  for (const bar of [...bars].sort((left, right) => left.date.localeCompare(right.date))) {
    const bucket = timeframe === 'week' ? weekStart(bar.date) : monthStart(bar.date)
    if (!bucket) continue
    const group = groups.get(bucket) ?? []
    group.push(bar)
    groups.set(bucket, group)
  }

  return [...groups.entries()].map(([date, group]) => ({
    date,
    open: group[0]?.open ?? 0,
    high: Math.max(...group.map((bar) => bar.high)),
    low: Math.min(...group.map((bar) => bar.low)),
    close: group[group.length - 1]?.close ?? 0,
    volume: group.some((bar) => bar.volume !== null)
      ? group.reduce((total, bar) => total + (bar.volume ?? 0), 0)
      : null,
  }))
}

export function calculateTechnicalIndicators(
  bars: TechnicalBar[],
): TechnicalIndicators {
  const closes = bars.map((bar) => bar.close)
  const bollinger = calculateBollinger(closes, 20, 2)
  const macd = calculateMacd(closes, 12, 26, 9)

  return {
    ma5: movingAverage(closes, 5),
    ma20: movingAverage(closes, 20),
    ma60: movingAverage(closes, 60),
    bollinger,
    rsi: calculateRsi(closes, 14),
    macd,
  }
}

export function normalizeTechnicalSeries(series: TechnicalSeriesPoint[]): TechnicalSeriesPoint[] {
  return series.map((item) => {
    const base = item.values.find((value) => value !== null && Number.isFinite(value) && value > 0)
    return {
      ...item,
      values: base === undefined
        ? item.values.map(() => null)
        : item.values.map((value) => value === null ? null : (value / base) * 100),
    }
  })
}

export function normalizeTechnicalSeriesByDate(series: TechnicalSeries[]): NormalizedTechnicalComparison {
  if (series.length === 0) return { dates: [], series: [] }

  const dateSets = series.map((item) => new Set(item.bars.map((bar) => bar.date)))
  const dates = [...dateSets[0]!]
    .filter((date) => dateSets.every((dateSet) => dateSet.has(date)))
    .sort()
  const aligned = series.map((item) => {
    const closes = new Map(item.bars.map((bar) => [bar.date, bar.close]))
    return {
      key: item.key,
      symbol: item.symbol,
      market: item.market,
      values: dates.map((date) => closes.get(date) ?? null),
    }
  })

  return { dates, series: normalizeTechnicalSeries(aligned) }
}

export function createDemoTechnicalBars(
  symbol: string,
  market: TechnicalMarket,
  days = 260,
  now = new Date(),
): TechnicalBar[] {
  const seed = [...`${market}:${symbol}`].reduce((total, character) => total + character.charCodeAt(0), 0)
  const end = new Date(now)
  end.setUTCHours(0, 0, 0, 0)
  const cursor = new Date(end)
  cursor.setUTCDate(cursor.getUTCDate() - Math.ceil(days * 1.45))
  let previousClose = (market === 'TW' ? 420 : 180) + (seed % 240)
  const bars: TechnicalBar[] = []
  let index = 0

  while (cursor <= end && bars.length < days) {
    const weekday = cursor.getUTCDay()
    if (weekday !== 0 && weekday !== 6) {
      const wave = Math.sin((index + seed) / 8) * 0.012
      const drift = 0.00035 + Math.sin((index + seed) / 31) * 0.0004
      const open = previousClose * (1 + Math.sin((index + seed) / 5) * 0.004)
      const close = Math.max(1, open * (1 + wave + drift))
      const high = Math.max(open, close) * (1 + 0.004 + Math.abs(Math.sin(index)) * 0.006)
      const low = Math.min(open, close) * (1 - 0.004 - Math.abs(Math.cos(index)) * 0.005)
      bars.push({
        date: cursor.toISOString().slice(0, 10),
        open,
        high,
        low,
        close,
        volume: Math.round((market === 'TW' ? 1_500_000 : 2_200_000) * (1 + (Math.sin((index + seed) / 4) + 1) * 0.35)),
      })
      previousClose = close
      index += 1
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  return bars
}

function movingAverage(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = values.map(() => null)
  if (period < 1) return result

  for (let index = period - 1; index < values.length; index += 1) {
    const window = values.slice(index - period + 1, index + 1)
    result[index] = window.reduce((total, value) => total + value, 0) / period
  }
  return result
}

function calculateBollinger(
  values: number[],
  period: number,
  multiplier: number,
): TechnicalIndicators['bollinger'] {
  const middle = movingAverage(values, period)
  const upper: Array<number | null> = values.map(() => null)
  const lower: Array<number | null> = values.map(() => null)

  for (let index = period - 1; index < values.length; index += 1) {
    const window = values.slice(index - period + 1, index + 1)
    const average = middle[index]
    if (average === null) continue
    const variance = window.reduce((total, value) => total + (value - average) ** 2, 0) / period
    const deviation = Math.sqrt(variance) * multiplier
    upper[index] = average + deviation
    lower[index] = average - deviation
  }

  return { upper, middle, lower }
}

function calculateRsi(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = values.map(() => null)
  if (period < 1 || values.length <= period) return result

  let gainTotal = 0
  let lossTotal = 0
  for (let index = 1; index <= period; index += 1) {
    const change = values[index]! - values[index - 1]!
    gainTotal += Math.max(change, 0)
    lossTotal += Math.max(-change, 0)
  }

  let averageGain = gainTotal / period
  let averageLoss = lossTotal / period
  result[period] = rsiValue(averageGain, averageLoss)

  for (let index = period + 1; index < values.length; index += 1) {
    const change = values[index]! - values[index - 1]!
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period
    result[index] = rsiValue(averageGain, averageLoss)
  }

  return result
}

function rsiValue(averageGain: number, averageLoss: number): number {
  if (averageLoss === 0) return averageGain === 0 ? 50 : 100
  return 100 - (100 / (1 + averageGain / averageLoss))
}

function calculateMacd(
  values: number[],
  fastPeriod: number,
  slowPeriod: number,
  signalPeriod: number,
): TechnicalIndicators['macd'] {
  const fast = exponentialMovingAverage(values, fastPeriod)
  const slow = exponentialMovingAverage(values, slowPeriod)
  const macd = values.map((_, index) => fast[index] === null || slow[index] === null ? null : fast[index]! - slow[index]!)
  const signal = exponentialMovingAverage(macd, signalPeriod)
  const histogram = macd.map((value, index) => value === null || signal[index] === null ? null : value - signal[index]!)
  return { macd, signal, histogram }
}

function exponentialMovingAverage(values: Array<number | null>, period: number): Array<number | null> {
  const result: Array<number | null> = values.map(() => null)
  if (period < 1) return result

  let count = 0
  let total = 0
  let previous: number | null = null
  const multiplier = 2 / (period + 1)

  for (let index = 0; index < values.length; index += 1) {
    const value = values[index]
    if (value === null) continue

    if (previous === null) {
      count += 1
      total += value
      if (count === period) {
        previous = total / period
        result[index] = previous
      }
      continue
    }

    previous = (value - previous) * multiplier + previous
    result[index] = previous
  }

  return result
}

function weekStart(value: string): string | null {
  const date = parseDate(value)
  if (!date) return null
  const offset = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - offset)
  return date.toISOString().slice(0, 10)
}

function monthStart(value: string): string | null {
  const date = parseDate(value)
  return date ? `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01` : null
}

function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date
}
