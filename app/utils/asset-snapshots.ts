export interface AssetSnapshot {
  id: string
  snapshotDate: string
  totalValue: number
  stockValue: number
  cashValue: number
  createdAt: string
}

export function parseAssetSnapshotRow(value: unknown): AssetSnapshot {
  if (!isRecord(value)) throw new Error('資產快照資料格式無效')

  const id = value.id
  const snapshotDate = value.snapshot_date
  const totalValue = Number(value.total_value)
  const stockValue = Number(value.stock_value)
  const cashValue = Number(value.cash_value)
  const createdAt = value.created_at

  if (
    typeof id !== 'string' ||
    typeof snapshotDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate) ||
    !Number.isFinite(totalValue) || totalValue < 0 ||
    !Number.isFinite(stockValue) || stockValue < 0 ||
    !Number.isFinite(cashValue) || cashValue < 0 ||
    typeof createdAt !== 'string'
  ) {
    throw new Error('資產快照資料格式無效')
  }

  return { id, snapshotDate, totalValue, stockValue, cashValue, createdAt }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
