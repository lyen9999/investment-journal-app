export const marketIndicatorKeys = ['taiwan', 'sp500', 'vix', 'nasdaq100', 'breadth', 'sp500Breadth'] as const

export type MarketIndicatorKey = typeof marketIndicatorKeys[number]
export type MarketIndicatorStatus = 'ok' | 'stale' | 'unavailable'

export interface MarketBreadth {
  advancing: number
  declining: number
  unchanged: number
}

export interface MarketIndicator {
  key: MarketIndicatorKey
  label: string
  description: string
  value: number | null
  change: number | null
  changePercent: number | null
  dataDate: string | null
  source: string | null
  status: MarketIndicatorStatus
  breadth: MarketBreadth | null
}

export interface MarketBackgroundData {
  snapshotDate: string
  fetchedAt: string | null
  complete: boolean
  indicators: Record<MarketIndicatorKey, MarketIndicator>
  warning?: string
  storageWarning?: string
}
