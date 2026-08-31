export interface AssetSnapshot {
  id: string
  snapshotDate: string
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
    !Number.isFinite(totalValue) || totalValue < 0 ||
    (unrealizedPnl !== null && !Number.isFinite(unrealizedPnl)) ||
    !Number.isFinite(stockValue) || stockValue < 0 ||
    !Number.isFinite(cashValue) || cashValue < 0 ||
    (source !== null && typeof source !== 'string') ||
    typeof createdAt !== 'string'
  ) {
    throw new Error('資產快照資料格式無效')
  }

  return { id, snapshotDate, totalValue, unrealizedPnl, stockValue, cashValue, source, createdAt }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
