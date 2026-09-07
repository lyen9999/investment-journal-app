import type { H3Event } from 'h3'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type {
  MarketBreadth,
  MarketBackgroundData,
  MarketIndicator,
  MarketIndicatorKey,
} from '../../app/utils/market-background.ts'
import { marketIndicatorKeys } from '../../app/utils/market-background.ts'
import { parseDataDate, parsePrice } from './quotes.ts'

export type MarketSnapshotStatus = 'ok' | 'unavailable'
export type MarketSourceKey = 'twse' | 'fred' | 'yahoo'

type NumericValue = number | string | null | undefined

export interface MarketSnapshotRow {
  snapshot_date: string
  fetched_at: string | null
  taiwan_value: NumericValue
  taiwan_data_date: string | null
  taiwan_source: MarketSourceKey | string | null
  taiwan_status: MarketSnapshotStatus | string
  sp500_value: NumericValue
  sp500_data_date: string | null
  sp500_source: MarketSourceKey | string | null
  sp500_status: MarketSnapshotStatus | string
  nasdaq100_value: NumericValue
  nasdaq100_data_date: string | null
  nasdaq100_source: MarketSourceKey | string | null
  nasdaq100_status: MarketSnapshotStatus | string
  vix_value: NumericValue
  vix_data_date: string | null
  vix_source: MarketSourceKey | string | null
  vix_status: MarketSnapshotStatus | string
  breadth_net: NumericValue
  breadth_advancing: NumericValue
  breadth_declining: NumericValue
  breadth_unchanged: NumericValue
  breadth_data_date: string | null
  breadth_source: MarketSourceKey | string | null
  breadth_status: MarketSnapshotStatus | string
}

interface MarketValue {
  value: number
  dataDate: string
  source: MarketSourceKey
  breadth?: MarketBreadth
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      timestamp?: number[]
      indicators?: {
        quote?: Array<{ close?: Array<number | null> }>
      }
    } | null>
  }
}

interface FredResponse {
  observations?: Array<{
    date?: string
    value?: string
  }>
}

const REQUEST_TIMEOUT = 8_000
const MARKET_KEYS: MarketIndicatorKey[] = [...marketIndicatorKeys]

export const MARKET_SOURCE_LABELS: Record<MarketSourceKey, string> = {
  twse: '臺灣證交所 OpenAPI',
  fred: 'FRED',
  yahoo: 'Yahoo Finance（yfinance）',
}

const INDICATOR_META: Record<MarketIndicatorKey, { label: string; description: string }> = {
  taiwan: { label: '台灣加權指數', description: '台股大盤每日收盤位置。' },
  sp500: { label: 'S&P 500', description: '美國大型股市場每日收盤位置。' },
  vix: { label: 'VIX', description: '市場波動指標，不是買賣訊號。' },
  nasdaq100: { label: 'Nasdaq 100', description: '美國大型科技與成長股市場每日收盤位置。' },
  breadth: { label: '市場廣度 Breadth', description: '台股當日上漲、下跌與平盤家數。' },
}

const SNAPSHOT_FIELDS = {
  taiwan: { value: 'taiwan_value', date: 'taiwan_data_date', source: 'taiwan_source', status: 'taiwan_status' },
  sp500: { value: 'sp500_value', date: 'sp500_data_date', source: 'sp500_source', status: 'sp500_status' },
  vix: { value: 'vix_value', date: 'vix_data_date', source: 'vix_source', status: 'vix_status' },
  nasdaq100: { value: 'nasdaq100_value', date: 'nasdaq100_data_date', source: 'nasdaq100_source', status: 'nasdaq100_status' },
  breadth: { value: 'breadth_net', date: 'breadth_data_date', source: 'breadth_source', status: 'breadth_status' },
} as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function dateDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1_000).toISOString().slice(0, 10)
}

function localDate(timestamp: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(new Date(timestamp * 1_000))
}

function nowInTimeZone(timeZone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).formatToParts(new Date())
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '0'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) }
}

function isCompletedDailyClose(timestamp: number, market: 'TW' | 'US'): boolean {
  const timeZone = market === 'TW' ? 'Asia/Taipei' : 'America/New_York'
  const closeMinutes = market === 'TW' ? 13 * 60 + 45 : 16 * 60 + 15
  const dataDate = localDate(timestamp, timeZone)
  const now = nowInTimeZone(timeZone)
  return dataDate < now.date || (dataDate === now.date && now.minutes >= closeMinutes)
}

function parseCount(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const count = Number(String(value).replaceAll(',', '').trim())
  return Number.isSafeInteger(count) && count >= 0 ? count : null
}

export function parseMarketBreadthRow(row: Record<string, unknown> | undefined): MarketBreadth | null {
  const advancing = parseCount(row?.['上漲'] ?? row?.['上漲家數'])
  const declining = parseCount(row?.['下跌'] ?? row?.['下跌家數'])
  const unchanged = parseCount(row?.['持平'] ?? row?.['持平家數'])
  if (advancing === null || declining === null || unchanged === null) return null
  return { advancing, declining, unchanged }
}

interface TaiwanMarketValues {
  taiwan: MarketValue | null
  breadth: MarketValue | null
}

async function fetchTaiwanMarketValues(): Promise<TaiwanMarketValues> {
  try {
    const [indexResponse, breadthResponse] = await Promise.all([
      $fetch<unknown>('https://openapi.twse.com.tw/v1/exchangeReport/MI_INDEX', {
        timeout: REQUEST_TIMEOUT,
      }),
      $fetch<unknown>('https://openapi.twse.com.tw/v1/opendata/twtazu_od', {
        timeout: REQUEST_TIMEOUT,
      }),
    ])
    const indexRow = (Array.isArray(indexResponse) ? indexResponse : [])
      .filter(isRecord)
      .find((item) => String(item['指數'] ?? '').includes('發行量加權'))
    const breadthRow = (Array.isArray(breadthResponse) ? breadthResponse : [])
      .filter(isRecord)
      .find((item) => String(item['類型'] ?? '') === '整體市場')
    const value = parsePrice(indexRow?.['收盤指數'])
    const dataDate = parseDataDate(indexRow?.['日期'] ?? indexRow?.['Date'] ?? indexRow?.['date'])
    const breadth = parseMarketBreadthRow(breadthRow)
    const breadthDataDate = parseDataDate(breadthRow?.['出表日期'] ?? breadthRow?.['日期'])
    return {
      taiwan: value !== null && dataDate !== null ? { value, dataDate, source: 'twse' } : null,
      breadth: breadth && breadthDataDate !== null
        ? { value: breadth.advancing - breadth.declining, dataDate: breadthDataDate, source: 'twse', breadth }
        : null,
    }
  } catch {
    return { taiwan: null, breadth: null }
  }
}

async function fetchFredSeries(seriesId: 'SP500' | 'VIXCLS', apiKey: string | undefined): Promise<MarketValue | null> {
  if (!apiKey) return null

  try {
    const params = new URLSearchParams({
      series_id: seriesId,
      api_key: apiKey,
      file_type: 'json',
      observation_start: dateDaysAgo(90),
      sort_order: 'desc',
      limit: '30',
    })
    const response = await $fetch<FredResponse>(
      `https://api.stlouisfed.org/fred/series/observations?${params.toString()}`,
      { timeout: REQUEST_TIMEOUT },
    )
    const observation = (response.observations ?? [])
      .map((item) => ({ value: parsePrice(item.value), dataDate: parseDataDate(item.date) }))
      .find((item) => item.value !== null && item.dataDate !== null)
    if (observation?.value === null || observation?.dataDate === null || !observation) return null
    return { value: observation.value, dataDate: observation.dataDate, source: 'fred' }
  } catch {
    return null
  }
}

async function fetchYahooIndex(symbol: '^TWII' | '^GSPC' | '^VIX' | '^NDX', market: 'TW' | 'US'): Promise<MarketValue | null> {
  try {
    const params = new URLSearchParams({
      range: '10d',
      interval: '1d',
      includePrePost: 'false',
      events: 'div,splits',
    })
    const response = await $fetch<YahooChartResponse>(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${params.toString()}`,
      { timeout: REQUEST_TIMEOUT },
    )
    const result = response.chart?.result?.[0]
    if (!result) return null

    const timestamps = result.timestamp ?? []
    const closes = result.indicators?.quote?.[0]?.close ?? []
    const candidates = closes
      .map((close, index) => {
        const timestamp = timestamps[index]
        const value = parsePrice(close)
        if (timestamp === undefined || value === null || !isCompletedDailyClose(timestamp, market)) return null
        return { value, dataDate: parseDataDate(localDate(timestamp, market === 'TW' ? 'Asia/Taipei' : 'America/New_York')) }
      })
      .filter((item): item is { value: number; dataDate: string } => item !== null && item.dataDate !== null)
      .sort((left, right) => left.dataDate.localeCompare(right.dataDate))
    const latest = candidates.at(-1)
    return latest ? { ...latest, source: 'yahoo' } : null
  } catch {
    return null
  }
}

async function fetchMarketValue(
  key: MarketIndicatorKey,
  fredApiKey: string | undefined,
  taiwanValues: TaiwanMarketValues | null,
): Promise<MarketValue | null> {
  if (key === 'taiwan') return taiwanValues?.taiwan ?? await fetchYahooIndex('^TWII', 'TW')
  if (key === 'breadth') return taiwanValues?.breadth ?? null
  if (key === 'sp500') return await fetchFredSeries('SP500', fredApiKey) ?? await fetchYahooIndex('^GSPC', 'US')
  if (key === 'nasdaq100') return await fetchYahooIndex('^NDX', 'US')
  return await fetchFredSeries('VIXCLS', fredApiKey) ?? await fetchYahooIndex('^VIX', 'US')
}

export async function fetchMarketBackgroundValues(
  keys: MarketIndicatorKey[],
  fredApiKey: string | undefined,
): Promise<Partial<Record<MarketIndicatorKey, MarketValue>>> {
  const taiwanValuesPromise = keys.some((key) => key === 'taiwan' || key === 'breadth')
    ? fetchTaiwanMarketValues()
    : null
  const entries = await Promise.all(keys.map(async (key) => {
    const taiwanValues = taiwanValuesPromise && (key === 'taiwan' || key === 'breadth')
      ? await taiwanValuesPromise
      : null
    return [key, await fetchMarketValue(key, fredApiKey, taiwanValues)] as const
  }))
  return Object.fromEntries(entries.filter((entry): entry is [MarketIndicatorKey, MarketValue] => entry[1] !== null))
}

function emptySnapshot(snapshotDate: string): MarketSnapshotRow {
  return {
    snapshot_date: snapshotDate,
    fetched_at: null,
    taiwan_value: null,
    taiwan_data_date: null,
    taiwan_source: null,
    taiwan_status: 'unavailable',
    sp500_value: null,
    sp500_data_date: null,
    sp500_source: null,
    sp500_status: 'unavailable',
    nasdaq100_value: null,
    nasdaq100_data_date: null,
    nasdaq100_source: null,
    nasdaq100_status: 'unavailable',
    vix_value: null,
    vix_data_date: null,
    vix_source: null,
    vix_status: 'unavailable',
    breadth_net: null,
    breadth_advancing: null,
    breadth_declining: null,
    breadth_unchanged: null,
    breadth_data_date: null,
    breadth_source: null,
    breadth_status: 'unavailable',
  }
}

function toNumber(value: NumericValue): number | null {
  if (value === null || value === '' || value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function toNonNegativeInteger(value: NumericValue): number | null {
  const number = toNumber(value)
  return number !== null && Number.isSafeInteger(number) && number >= 0 ? number : null
}

function sourcePriority(source: string | null): number {
  return source === 'twse' || source === 'fred' ? 2 : source === 'yahoo' ? 1 : 0
}

function shouldReplaceIndicator(row: MarketSnapshotRow, key: MarketIndicatorKey, incoming: MarketValue): boolean {
  const fields = SNAPSHOT_FIELDS[key]
  const currentDate = row[fields.date]
  const currentValue = toNumber(row[fields.value])
  const currentSource = row[fields.source]
  if (row[fields.status] !== 'ok' || currentValue === null || typeof currentDate !== 'string') return true
  if (incoming.dataDate !== currentDate) return incoming.dataDate > currentDate
  return sourcePriority(incoming.source) >= sourcePriority(typeof currentSource === 'string' ? currentSource : null)
}

function snapshotBreadth(row: MarketSnapshotRow): MarketBreadth | null {
  const advancing = toNonNegativeInteger(row.breadth_advancing)
  const declining = toNonNegativeInteger(row.breadth_declining)
  const unchanged = toNonNegativeInteger(row.breadth_unchanged)
  return advancing !== null && declining !== null && unchanged !== null
    ? { advancing, declining, unchanged }
    : null
}

export function mergeMarketSnapshot(
  existing: MarketSnapshotRow | null,
  snapshotDate: string,
  incoming: Partial<Record<MarketIndicatorKey, MarketValue>>,
  fetchedAt: string,
): { row: MarketSnapshotRow; changed: boolean } {
  const row = existing ? { ...existing, snapshot_date: snapshotDate } : emptySnapshot(snapshotDate)
  let changed = false

  for (const key of MARKET_KEYS) {
    const value = incoming[key]
    if (!value || (key === 'breadth' && !value.breadth) || !shouldReplaceIndicator(row, key, value)) continue
    const fields = SNAPSHOT_FIELDS[key]
    row[fields.value] = value.value
    row[fields.date] = value.dataDate
    row[fields.source] = value.source
    row[fields.status] = 'ok'
    if (key === 'breadth' && value.breadth) {
      row.breadth_advancing = value.breadth.advancing
      row.breadth_declining = value.breadth.declining
      row.breadth_unchanged = value.breadth.unchanged
    }
    changed = true
  }

  if (changed) row.fetched_at = fetchedAt
  return { row, changed }
}

export function isCompleteMarketIndicator(row: MarketSnapshotRow, key: MarketIndicatorKey): boolean {
  const fields = SNAPSHOT_FIELDS[key]
  const baseComplete = row[fields.status] === 'ok' &&
    toNumber(row[fields.value]) !== null &&
    typeof row[fields.date] === 'string' &&
    Boolean(row[fields.date]) &&
    typeof row[fields.source] === 'string' &&
    Boolean(row[fields.source]?.trim())
  if (!baseComplete) return false
  if (key !== 'breadth') return true

  const breadth = snapshotBreadth(row)
  return breadth !== null && toNumber(row.breadth_net) === breadth.advancing - breadth.declining
}

export function isCompleteMarketSnapshot(row: MarketSnapshotRow | null): boolean {
  return row !== null && MARKET_KEYS.every((key) => isCompleteMarketIndicator(row, key))
}

function previousValue(row: MarketSnapshotRow, rows: MarketSnapshotRow[], key: MarketIndicatorKey): number | null {
  const fields = SNAPSHOT_FIELDS[key]
  const currentDate = row[fields.date]
  if (typeof currentDate !== 'string') return null

  for (const candidate of rows) {
    const candidateDate = candidate[fields.date]
    const value = toNumber(candidate[fields.value])
    if (isCompleteMarketIndicator(candidate, key) && value !== null && typeof candidateDate === 'string' && candidateDate < currentDate) {
      return value
    }
  }
  return null
}

function buildIndicator(row: MarketSnapshotRow, rows: MarketSnapshotRow[], key: MarketIndicatorKey): MarketIndicator {
  const fields = SNAPSHOT_FIELDS[key]
  const value = toNumber(row[fields.value])
  const dataDate = typeof row[fields.date] === 'string' ? row[fields.date] : null
  const sourceKey = typeof row[fields.source] === 'string' ? row[fields.source] as MarketSourceKey : null
  const status: MarketSnapshotStatus = isCompleteMarketIndicator(row, key) ? 'ok' : 'unavailable'
  const previous = status === 'ok' ? previousValue(row, rows, key) : null
  const change = value !== null && previous !== null ? value - previous : null
  return {
    key,
    label: INDICATOR_META[key].label,
    description: INDICATOR_META[key].description,
    value: status === 'ok' ? value : null,
    change,
    changePercent: change !== null && previous !== null && previous !== 0 ? change / previous : null,
    dataDate: status === 'ok' ? dataDate : null,
    source: status === 'ok' && sourceKey ? MARKET_SOURCE_LABELS[sourceKey] ?? sourceKey : null,
    status,
    breadth: status === 'ok' && key === 'breadth' ? snapshotBreadth(row) : null,
  }
}

export function toMarketBackgroundData(
  row: MarketSnapshotRow,
  previousRows: MarketSnapshotRow[],
  options: { warning?: string; storageWarning?: string } = {},
): MarketBackgroundData {
  const indicators = Object.fromEntries(
    MARKET_KEYS.map((key) => [key, buildIndicator(row, previousRows, key)]),
  ) as Record<MarketIndicatorKey, MarketIndicator>
  return {
    snapshotDate: row.snapshot_date,
    fetchedAt: row.fetched_at,
    complete: isCompleteMarketSnapshot(row),
    indicators,
    ...options,
  }
}

export function createMarketDatabaseClient(event: H3Event, privileged = false): SupabaseClient | null {
  const config = useRuntimeConfig(event)
  const key = privileged ? config.supabaseServiceRoleKey : config.public.supabasePublishableKey
  if (!config.public.supabaseUrl || !key) return null
  return createClient(config.public.supabaseUrl, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function readMarketSnapshots(event: H3Event, snapshotDate: string): Promise<{
  current: MarketSnapshotRow | null
  previous: MarketSnapshotRow[]
}> {
  const client = createMarketDatabaseClient(event)
  if (!client) throw new Error('缺少 Supabase 環境變數')

  const [currentResult, previousResult] = await Promise.all([
    client.from('market_daily_snapshots').select('*').eq('snapshot_date', snapshotDate).maybeSingle(),
    client.from('market_daily_snapshots').select('*').lt('snapshot_date', snapshotDate).order('snapshot_date', { ascending: false }).limit(60),
  ])
  if (currentResult.error) throw currentResult.error
  if (previousResult.error) throw previousResult.error
  return {
    current: currentResult.data as MarketSnapshotRow | null,
    previous: (previousResult.data ?? []) as MarketSnapshotRow[],
  }
}

export async function saveMarketSnapshot(event: H3Event, row: MarketSnapshotRow): Promise<boolean> {
  const client = createMarketDatabaseClient(event, true)
  if (!client) return false
  const { error } = await client.from('market_daily_snapshots').upsert(row, { onConflict: 'snapshot_date' })
  if (error) throw error
  return true
}
