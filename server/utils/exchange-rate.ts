import type { SupabaseClient } from '@supabase/supabase-js'
import { parseExchangeRateData, type ExchangeRateData } from '../../app/utils/exchange-rate'

const REQUEST_TIMEOUT = 8_000

export interface ExchangeRateRow {
  snapshot_date: string
  usd_to_twd: number | string
  rate_date: string
  source: string
  fetched_at: string
}

export interface FreshExchangeRate {
  usdToTwd: number
  rateDate: string
  source: string
}

interface FrankfurterResponse {
  base?: string
  quote?: string
  date?: string
  rate?: number | string
}

interface ExchangeRateApiResponse {
  result?: string
  time_last_update_unix?: number
  rates?: Record<string, number | string | undefined>
}

export async function readExchangeRateSnapshots(
  client: SupabaseClient,
  snapshotDate: string,
): Promise<{ current: ExchangeRateData | null; latest: ExchangeRateData | null }> {
  const fields = 'snapshot_date, usd_to_twd, rate_date, source, fetched_at'
  const [currentResult, latestResult] = await Promise.all([
    client.from('exchange_rate_daily_snapshots').select(fields).eq('snapshot_date', snapshotDate).maybeSingle(),
    client.from('exchange_rate_daily_snapshots').select(fields).order('snapshot_date', { ascending: false }).limit(1).maybeSingle(),
  ])

  if (currentResult.error) throw currentResult.error
  if (latestResult.error) throw latestResult.error

  return {
    current: currentResult.data ? parseExchangeRateRow(currentResult.data as ExchangeRateRow) : null,
    latest: latestResult.data ? parseExchangeRateRow(latestResult.data as ExchangeRateRow) : null,
  }
}

export async function saveExchangeRateSnapshot(
  client: SupabaseClient,
  snapshotDate: string,
  fresh: FreshExchangeRate,
  fetchedAt: string,
): Promise<void> {
  const { error } = await client
    .from('exchange_rate_daily_snapshots')
    .upsert({
      snapshot_date: snapshotDate,
      usd_to_twd: fresh.usdToTwd,
      rate_date: fresh.rateDate,
      source: fresh.source,
      fetched_at: fetchedAt,
    }, { onConflict: 'snapshot_date' })

  if (error) throw error
}

export async function fetchFreshExchangeRate(): Promise<FreshExchangeRate> {
  try {
    return await fetchFrankfurter()
  } catch {
    return await fetchExchangeRateApi()
  }
}

export async function resolveDailyExchangeRate(
  client: SupabaseClient,
  snapshotDate: string,
): Promise<{ data: ExchangeRateData; warning?: string }> {
  let current: ExchangeRateData | null = null
  let latest: ExchangeRateData | null = null
  try {
    const rows = await readExchangeRateSnapshots(client, snapshotDate)
    current = rows.current
    latest = rows.latest
  } catch {
    // Fetch a fresh value if the shared table is unavailable; saving will report a warning below.
  }
  if (current) return { data: current }

  let fresh: FreshExchangeRate
  try {
    fresh = await fetchFreshExchangeRate()
  } catch {
    if (latest) {
      return {
        data: { ...latest, warning: '今天匯率暫時無法更新，先沿用最近保存的匯率。' },
        warning: '今天匯率暫時無法更新，先沿用最近保存的匯率。',
      }
    }
    throw new Error('匯率來源目前無法更新，且沒有可沿用的資料')
  }

  const fetchedAt = new Date().toISOString()
  try {
    await saveExchangeRateSnapshot(client, snapshotDate, fresh, fetchedAt)
  } catch {
    return {
      data: parseExchangeRateData({ snapshotDate, ...fresh, fetchedAt }),
      warning: '匯率已取得，但尚未保存到共享資料庫。',
    }
  }

  return { data: parseExchangeRateData({ snapshotDate, ...fresh, fetchedAt }) }
}

export function parseExchangeRateRow(row: ExchangeRateRow): ExchangeRateData {
  return parseExchangeRateData({
    snapshotDate: row.snapshot_date,
    usdToTwd: row.usd_to_twd,
    rateDate: row.rate_date,
    source: row.source,
    fetchedAt: row.fetched_at,
  })
}

async function fetchFrankfurter(): Promise<FreshExchangeRate> {
  const data = await $fetch<FrankfurterResponse>('https://api.frankfurter.dev/v2/rate/USD/TWD', {
    timeout: REQUEST_TIMEOUT,
  })
  const rate = positiveNumber(data.rate)
  if (data.base !== 'USD' || data.quote !== 'TWD' || rate === null || !isValidDate(data.date)) {
    throw new Error('Frankfurter 匯率資料格式無效')
  }
  return { usdToTwd: rate, rateDate: data.date!, source: 'Frankfurter（ECB）' }
}

async function fetchExchangeRateApi(): Promise<FreshExchangeRate> {
  const data = await $fetch<ExchangeRateApiResponse>('https://open.er-api.com/v6/latest/USD', {
    timeout: REQUEST_TIMEOUT,
  })
  const rate = positiveNumber(data.rates?.TWD)
  const rateDate = dateFromUnix(data.time_last_update_unix)
  if (data.result !== 'success' || rate === null || rateDate === null) {
    throw new Error('ExchangeRate-API 匯率資料格式無效')
  }
  return { usdToTwd: rate, rateDate, source: 'ExchangeRate-API' }
}

function positiveNumber(value: unknown): number | null {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : null
}

function dateFromUnix(value: unknown): string | null {
  const timestamp = Number(value)
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(timestamp * 1000))
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return date.toISOString().slice(0, 10) === value
}
