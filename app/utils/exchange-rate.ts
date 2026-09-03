export interface ExchangeRateData {
  snapshotDate: string | null
  usdToTwd: number
  rateDate: string | null
  source: string
  fetchedAt: string | null
  warning?: string
}

export function parseExchangeRateData(value: unknown): ExchangeRateData {
  if (!isRecord(value)) throw new Error('匯率資料格式無效')

  const snapshotDate = nullableDate(value.snapshotDate)
  const usdToTwd = Number(value.usdToTwd)
  const rateDate = nullableDate(value.rateDate)
  const source = value.source
  const fetchedAt = nullableString(value.fetchedAt)
  const warning = value.warning === null || value.warning === undefined
    ? undefined
    : value.warning

  if (
    !Number.isFinite(usdToTwd) || usdToTwd <= 0 ||
    !isValidDate(snapshotDate) ||
    !isValidDate(rateDate) ||
    typeof source !== 'string' || source.trim().length === 0 ||
    (warning !== undefined && typeof warning !== 'string')
  ) {
    throw new Error('匯率資料格式無效')
  }

  return {
    snapshotDate,
    usdToTwd,
    rateDate,
    source,
    fetchedAt,
    ...(typeof warning === 'string' && warning.length > 0 ? { warning } : {}),
  }
}

function nullableDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string' || !isDate(value)) throw new Error('匯率資料格式無效')
  return value
}

function nullableString(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string') throw new Error('匯率資料格式無效')
  return value
}

function isValidDate(value: string | null): boolean {
  return value === null || isDate(value)
}

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return date.toISOString().slice(0, 10) === value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
