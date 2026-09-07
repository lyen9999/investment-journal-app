import { createError, defineEventHandler, getQuery, setResponseHeader, type H3Event } from 'h3'
import { parseExchangeRateData, type ExchangeRateData } from '../../app/utils/exchange-rate'
import { createRateLimiter } from '../utils/rate-limit'
import { createMarketDatabaseClient } from '../utils/market-background'
import {
  fetchFreshExchangeRate,
  readExchangeRateSnapshots,
  saveExchangeRateSnapshot,
  type FreshExchangeRate,
} from '../utils/exchange-rate'

// ponytail: one process-wide guard is enough for this small MVP; use a shared job lock if traffic grows.
const externalRateLimiter = createRateLimiter({ maxRequests: 1, windowMs: 5 * 60_000 })

export default defineEventHandler(async (event): Promise<ExchangeRateData> => {
  const forceRefresh = ['1', 'true'].includes(String(getQuery(event).refresh ?? '').toLowerCase())
  const snapshotDate = taipeiDate()
  let current: ExchangeRateData | null = null
  let latest: ExchangeRateData | null = null

  try {
    const rows = await readRateSnapshots(event, snapshotDate)
    current = rows.current
    latest = rows.latest
  } catch {
  }

  if (current && !forceRefresh) return current

  const limit = externalRateLimiter.check('usd-twd')
  if (!limit.allowed) {
    if (latest) {
      return { ...latest, warning: '今天匯率已使用最近保存的資料。' }
    }
    setResponseHeader(event, 'retry-after', String(limit.retryAfterSeconds))
    throw createError({ statusCode: 429, statusMessage: '匯率更新過於頻繁，請稍後再試' })
  }

  let fresh: FreshExchangeRate
  try {
    fresh = await fetchFreshExchangeRate()
  } catch {
    if (latest) {
      return { ...latest, warning: '今天匯率暫時無法更新，先沿用最近保存的匯率。' }
    }
    throw createError({ statusCode: 502, statusMessage: '匯率來源目前無法更新，請稍後再試' })
  }

  const fetchedAt = new Date().toISOString()
  let warning: string | undefined
  try {
    if (!(await saveRateSnapshot(event, snapshotDate, fresh, fetchedAt))) {
      warning = '匯率已取得，但尚未保存到共享資料庫。'
    }
  } catch {
    warning = '匯率已取得，但這次尚未保存到共享資料庫。'
  }

  return parseExchangeRateData({
    snapshotDate,
    ...fresh,
    fetchedAt,
    ...(warning ? { warning } : {}),
  })
})

async function readRateSnapshots(event: H3Event, snapshotDate: string): Promise<{
  current: ExchangeRateData | null
  latest: ExchangeRateData | null
}> {
  const client = createMarketDatabaseClient(event) ?? createMarketDatabaseClient(event, true)
  if (!client) return { current: null, latest: null }

  return await readExchangeRateSnapshots(client, snapshotDate)
}

async function saveRateSnapshot(
  event: H3Event,
  snapshotDate: string,
  fresh: FreshExchangeRate,
  fetchedAt: string,
): Promise<boolean> {
  const client = createMarketDatabaseClient(event, true)
  if (!client) return false

  await saveExchangeRateSnapshot(client, snapshotDate, fresh, fetchedAt)
  return true
}

function taipeiDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}
