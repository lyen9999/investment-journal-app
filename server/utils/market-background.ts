import type { H3Event } from 'h3'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type {
  MarketBackgroundData,
  MarketIndicator,
  MarketIndicatorKey,
} from '../../app/utils/market-background'
import { parseDataDate, parsePrice } from './quotes.ts'

export type MarketSnapshotStatus = 'ok' | 'unavailable'
export type MarketSourceKey = 'twse' | 'fred' | 'yahoo'

type NumericValue = number | string | null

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
  vix_value: NumericValue
  vix_data_date: string | null
  vix_source: MarketSourceKey | string | null
  vix_status: MarketSnapshotStatus | string
}

interface MarketValue {
  value: number
  dataDate: string
  source: MarketSourceKey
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
const MARKET_KEYS: MarketIndicatorKey[] = ['taiwan', 'sp500', 'vix']

export const MARKET_SOURCE_LABELS: Record<MarketSourceKey, string> = {
  twse: '臺灣證交所 OpenAPI',
  fred: 'FRED',
  yahoo: 'Yahoo Finance（yfinance）',
}

const INDICATOR_META: Record<MarketIndicatorKey, { label: string; description: string }> = {
  taiwan: { label: '台灣加權指數', description: '台股大盤每日收盤位置。' },
  sp500: { label: 'S&P 500', description: '美國大型股市場每日收盤位置。' },
  vix: { label: 'VIX', description: '市場波動指標，不是買賣訊號。' },
}

const SNAPSHOT_FIELDS = {
  taiwan: { value: 'taiwan_value', date: 'taiwan_data_date', source: 'taiwan_source', status: 'taiwan_status' },
  sp500: { value: 'sp500_value', date: 'sp500_data_date', source: 'sp500_source', status: 'sp500_status' },
  vix: { value: 'vix_value', date: 'vix_data_date', source: 'vix_source', status: 'vix_status' },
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

async function fetchTaiwanWeightedIndex(): Promise<MarketValue | null> {
  try {
    const response = await $fetch<unknown>('https://openapi.twse.com.tw/v1/exchangeReport/MI_INDEX', {
      timeout: REQUEST_TIMEOUT,
    })
    const row = (Array.isArray(response) ? response : [])
      .filter(isRecord)
      .find((item) => String(item['指數'] ?? '').includes('發行量加權'))
    const value = parsePrice(row?.['收盤指數'])
    const dataDate = parseDataDate(row?.['日期'] ?? row?.['Date'] ?? row?.['date'])
    if (value === null || dataDate === null) return null
    return { value, dataDate, source: 'twse' }
  } catch {
    return null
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

async function fetchYahooIndex(symbol: '^TWII' | '^GSPC' | '^VIX', market: 'TW' | 'US'): Promise<MarketValue | null> {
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

async function fetchMarketValue(key: MarketIndicatorKey, fredApiKey: string | undefined): Promise<MarketValue | null> {
  if (key === 'taiwan') return await fetchTaiwanWeightedIndex() ?? await fetchYahooIndex('^TWII', 'TW')
  if (key === 'sp500') return await fetchFredSeries('SP500', fredApiKey) ?? await fetchYahooIndex('^GSPC', 'US')
  return await fetchFredSeries('VIXCLS', fredApiKey) ?? await fetchYahooIndex('^VIX', 'US')
}

export async function fetchMarketBackgroundValues(
  keys: MarketIndicatorKey[],
  fredApiKey: string | undefined,
): Promise<Partial<Record<MarketIndicatorKey, MarketValue>>> {
  const entries = await Promise.all(keys.map(async (key) => [key, await fetchMarketValue(key, fredApiKey)] as const))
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
    vix_value: null,
    vix_data_date: null,
    vix_source: null,
    vix_status: 'unavailable',
  }
}

function toNumber(value: NumericValue): number | null {
  if (value === null || value === '' || value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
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
    if (!value || !shouldReplaceIndicator(row, key, value)) continue
    const fields = SNAPSHOT_FIELDS[key]
    row[fields.value] = value.value
    row[fields.date] = value.dataDate
    row[fields.source] = value.source
    row[fields.status] = 'ok'
    changed = true
  }

  if (changed) row.fetched_at = fetchedAt
  return { row, changed }
}

export function isCompleteMarketIndicator(row: MarketSnapshotRow, key: MarketIndicatorKey): boolean {
  const fields = SNAPSHOT_FIELDS[key]
  return row[fields.status] === 'ok' &&
    toNumber(row[fields.value]) !== null &&
    typeof row[fields.date] === 'string' &&
    Boolean(row[fields.date]) &&
    typeof row[fields.source] === 'string' &&
    Boolean(row[fields.source]?.trim())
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
