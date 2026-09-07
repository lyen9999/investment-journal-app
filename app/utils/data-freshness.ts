export type FreshnessState = 'fresh' | 'stale' | 'unknown'

export const NEWS_STALE_AFTER_MS = 6 * 60 * 60 * 1_000
export const AI_STALE_AFTER_MS = 24 * 60 * 60 * 1_000

const DAY_MS = 24 * 60 * 60 * 1_000

export function getTimestampFreshness(
  value: string | null | undefined,
  maxAgeMs: number,
  nowMs = Date.now(),
): FreshnessState {
  if (!value) return 'unknown'

  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return 'unknown'

  return nowMs - timestamp > maxAgeMs ? 'stale' : 'fresh'
}

export function isTimestampBefore(
  value: string | null | undefined,
  reference: string | null | undefined,
): boolean {
  if (!value || !reference) return false

  const timestamp = Date.parse(value)
  const referenceTimestamp = Date.parse(reference)
  if (!Number.isFinite(timestamp) || !Number.isFinite(referenceTimestamp)) return false

  return timestamp < referenceTimestamp
}

export function getDailyDataFreshness(
  dataDate: string | null | undefined,
  options: { timeZone?: string; maxAgeDays?: number; now?: Date } = {},
): FreshnessState {
  if (!dataDate) return 'unknown'

  const dateTimestamp = parseDateOnly(dataDate)
  const todayTimestamp = parseDateOnly(dateInTimeZone(options.now ?? new Date(), options.timeZone ?? 'Asia/Taipei'))
  if (dateTimestamp === null || todayTimestamp === null) return 'unknown'

  // ponytail: a three-day grace avoids false stale warnings on weekends and most holidays; add an exchange calendar if exactness becomes necessary.
  const maxAgeDays = options.maxAgeDays ?? 3
  const ageDays = Math.floor((todayTimestamp - dateTimestamp) / DAY_MS)
  return ageDays > maxAgeDays ? 'stale' : 'fresh'
}

export function isDailyDataStale(
  dataDate: string | null | undefined,
  options: { timeZone?: string; maxAgeDays?: number; now?: Date } = {},
): boolean {
  return getDailyDataFreshness(dataDate, options) === 'stale'
}

function dateInTimeZone(value: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(value)
}

function parseDateOnly(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null

  const date = new Date(`${value}T00:00:00.000Z`)
  return date.toISOString().slice(0, 10) === value ? date.getTime() : null
}
