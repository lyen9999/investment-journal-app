export type SnapshotPeriod = 30 | 90 | 365 | 'custom'
export interface SnapshotDateRange { start: string; end: string }

export function snapshotDateRange(period: SnapshotPeriod, start = '', end = '', now = new Date()): SnapshotDateRange {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  if (period !== 'custom') {
    if (![30, 90, 365].includes(period)) throw new Error('請選擇有效期間')
    const first = new Date(`${today}T00:00:00Z`)
    first.setUTCDate(first.getUTCDate() - period + 1)
    return { start: first.toISOString().slice(0, 10), end: today }
  }
  for (const value of [start, end]) {
    const date = new Date(`${value}T00:00:00Z`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      throw new Error('請填寫有效的開始與結束日期')
    }
  }
  if (start > end) throw new Error('開始日期不能晚於結束日期')
  if (end > today) throw new Error('結束日期不能晚於今天')
  return { start, end }
}

export interface AssetSnapshot {
  id: string
  snapshotDate: string
  baseCurrency: 'TWD'
  usdToTwd: number | null
  exchangeRateDate: string | null
  exchangeRateSource: string | null
  totalValue: number
  unrealizedPnl: number | null
  stockValue: number
  cashValue: number
  source: string | null
  createdAt: string
}

export function parseAssetSnapshotRow(value: unknown): AssetSnapshot {
  if (!isRecord(value)) throw new Error('資產快照資料格式無效')

  const id = value.id
  const snapshotDate = value.snapshot_date
  const baseCurrency = value.base_currency ?? 'TWD'
  const rawUsdToTwd = value.usd_to_twd
  const usdToTwd = rawUsdToTwd === null || rawUsdToTwd === undefined || rawUsdToTwd === ''
    ? null
    : Number(rawUsdToTwd)
  const exchangeRateDate = nullableDate(value.exchange_rate_date)
  const exchangeRateSource = value.exchange_rate_source === null || value.exchange_rate_source === undefined
    ? null
    : value.exchange_rate_source
  const totalValue = Number(value.total_value)
  const rawUnrealizedPnl = value.total_unrealized_pnl
  const unrealizedPnl = rawUnrealizedPnl === null || rawUnrealizedPnl === undefined
    ? null
    : Number(rawUnrealizedPnl)
  const stockValue = Number(value.stock_value)
  const cashValue = Number(value.cash_value)
  const source = value.source === null || value.source === undefined ? null : value.source
  const createdAt = value.created_at

  if (
    typeof id !== 'string' ||
    typeof snapshotDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate) ||
    baseCurrency !== 'TWD' ||
    (usdToTwd !== null && (!Number.isFinite(usdToTwd) || usdToTwd <= 0)) ||
    (exchangeRateDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(exchangeRateDate)) ||
    (exchangeRateSource !== null && (typeof exchangeRateSource !== 'string' || exchangeRateSource.trim().length === 0)) ||
    !Number.isFinite(totalValue) || totalValue < 0 ||
    (unrealizedPnl !== null && !Number.isFinite(unrealizedPnl)) ||
    !Number.isFinite(stockValue) || stockValue < 0 ||
    !Number.isFinite(cashValue) || cashValue < 0 ||
    (source !== null && typeof source !== 'string') ||
    typeof createdAt !== 'string'
  ) {
    throw new Error('資產快照資料格式無效')
  }

  return {
    id,
    snapshotDate,
    baseCurrency: 'TWD',
    usdToTwd,
    exchangeRateDate,
    exchangeRateSource,
    totalValue,
    unrealizedPnl,
    stockValue,
    cashValue,
    source,
    createdAt,
  }
}

function nullableDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('資產快照資料格式無效')
  }
  const date = new Date(`${value}T00:00:00.000Z`)
  if (date.toISOString().slice(0, 10) !== value) throw new Error('資產快照資料格式無效')
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
