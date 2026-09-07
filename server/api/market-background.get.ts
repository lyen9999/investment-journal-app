import { createError, getQuery, getRequestIP, setResponseHeader } from 'h3'
import { marketIndicatorKeys } from '../../app/utils/market-background.ts'
import { createRateLimiter } from '../utils/rate-limit'
import {
  fetchMarketBackgroundValues,
  isCompleteMarketIndicator,
  isCompleteMarketSnapshot,
  mergeMarketSnapshot,
  readMarketSnapshots,
  saveMarketSnapshot,
  toMarketBackgroundData,
} from '../utils/market-background'

// ponytail: process-local limits fit this single-server MVP; use shared storage before multi-instance deployment.
const manualRateLimiter = createRateLimiter({ maxRequests: 1, windowMs: 10 * 60_000 })
const globalRefreshRateLimiter = createRateLimiter({ maxRequests: 1, windowMs: 5 * 60_000 })

function taipeiDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Taipei',
  }).format(new Date())
}

export default defineEventHandler(async (event) => {
  const forceRefresh = ['1', 'true'].includes(String(getQuery(event).refresh ?? '').toLowerCase())
  if (forceRefresh) {
    const limit = manualRateLimiter.check(getRequestIP(event) ?? 'unknown')
    if (!limit.allowed) {
      setResponseHeader(event, 'Retry-After', String(limit.retryAfterSeconds))
      throw createError({ statusCode: 429, message: '市場資料更新過於頻繁，請稍後再試' })
    }
  }

  const snapshotDate = taipeiDate()
  let snapshots: Awaited<ReturnType<typeof readMarketSnapshots>>
  try {
    snapshots = await readMarketSnapshots(event, snapshotDate)
  } catch {
    throw createError({ statusCode: 503, message: '市場資料表尚未準備好，請先執行最新的 Supabase 設定 SQL' })
  }

  const current = snapshots.current
  const needsFetch = forceRefresh || !isCompleteMarketSnapshot(current)
  if (!needsFetch && current) return toMarketBackgroundData(current, snapshots.previous)

  const limit = globalRefreshRateLimiter.check('market-background')
  if (!limit.allowed) {
    if (current) {
      return toMarketBackgroundData(current, snapshots.previous, { warning: '市場資料剛更新過，先顯示目前保存的資料。' })
    }
    setResponseHeader(event, 'Retry-After', String(limit.retryAfterSeconds))
    throw createError({ statusCode: 429, message: '市場資料剛更新過，請稍後再試' })
  }

  const keys = forceRefresh || !current
    ? marketIndicatorKeys
    : marketIndicatorKeys.filter((key) => !isCompleteMarketIndicator(current, key))
  const config = useRuntimeConfig(event)
  const fetchedAt = new Date().toISOString()
  const incoming = await fetchMarketBackgroundValues([...keys], config.fredApiKey)
  const incomingCount = Object.keys(incoming).length

  if (incomingCount === 0) {
    if (current) {
      return toMarketBackgroundData(current, snapshots.previous, { warning: '這次沒有取得更新資料，先顯示上次保存的結果。' })
    }
    throw createError({ statusCode: 502, message: '市場資料來源目前無法更新，請稍後再試' })
  }

  const merged = mergeMarketSnapshot(current, snapshotDate, incoming, fetchedAt)
  let storageWarning: string | undefined
  try {
    if (!(await saveMarketSnapshot(event, merged.row))) {
      storageWarning = '目前可以顯示市場資料，但尚未設定 server 保存金鑰；請補上 NUXT_SUPABASE_SERVICE_ROLE_KEY。'
    }
  } catch {
    storageWarning = '市場資料已取得，但這次尚未保存到資料庫。'
  }

  return toMarketBackgroundData(merged.row, snapshots.previous, { storageWarning })
})
