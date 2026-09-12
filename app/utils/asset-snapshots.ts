import {
  dateInTaipei,
  holdingKey,
  type Currency,
  type Market,
  type PortfolioState,
  type TradeSide,
  type TransactionRecord,
  type CashDividend,
} from './portfolio.ts'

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
  details: AssetSnapshotDetails | null
}

export interface AssetSnapshotHolding {
  market: Market
  symbol: string
  quantity: number
  price: number
  currency: Currency
}

export interface AssetSnapshotValuation {
  holdings: AssetSnapshotHolding[]
  cash: Record<Currency, number>
  usdToTwd: number | null
}

export interface AssetSnapshotEventInput {
  id: string
  kind: 'trade' | 'cash_dividend'
  market: Market
  symbol: string
  occurredAt: string
  createdAt?: string
  currency: Currency
  side?: TradeSide
  quantity?: number
  price?: number
  fee?: number
  tax?: number
  amount?: number
}

export interface AssetSnapshotTransaction {
  id: string
  kind: AssetSnapshotEventInput['kind']
  market: Market
  symbol: string
  occurredAt: string
  side?: TradeSide
}

export interface AssetSnapshotBreakdown {
  stockPriceChange: number | null
  exchangeRateChange: number | null
  cashChange: number | null
  transactions: AssetSnapshotTransaction[]
  dataNotUpdated: string[]
}

export interface AssetSnapshotDetails {
  breakdown: AssetSnapshotBreakdown
  valuation: AssetSnapshotValuation
}

export interface AssetSnapshotBreakdownOptions {
  dataNotUpdated?: string[]
  previousSnapshotAvailable?: boolean
}

export function createAssetSnapshotValuation(
  portfolio: PortfolioState,
  prices: Record<string, number>,
  usdToTwd: number | null,
): AssetSnapshotValuation {
  const hasUsdExposure = portfolio.cash.USD > 0 || portfolio.holdings.some((holding) => holding.currency === 'USD')
  if (hasUsdExposure && (!Number.isFinite(usdToTwd) || (usdToTwd ?? 0) <= 0)) {
    throw new Error('含美元資產的快照缺少有效匯率')
  }

  return {
    holdings: portfolio.holdings.map((holding) => {
      const price = prices[holdingKey(holding.market, holding.symbol)]
      if (!Number.isFinite(price) || (price ?? 0) <= 0) {
        throw new Error(`缺少 ${holding.market}:${holding.symbol} 快照價格`)
      }
      return {
        market: holding.market,
        symbol: holding.symbol,
        quantity: holding.quantity,
        price: price as number,
        currency: holding.currency,
      }
    }),
    cash: { TWD: portfolio.cash.TWD, USD: portfolio.cash.USD },
    usdToTwd: hasUsdExposure ? usdToTwd : null,
  }
}

export function snapshotEventsBetween(
  trades: readonly TransactionRecord[],
  cashDividends: readonly CashDividend[],
  options: { fromDate?: string | null; toDate: string; baselineDate?: string | null },
): AssetSnapshotEventInput[] {
  const events: AssetSnapshotEventInput[] = [
    ...trades
      .filter((trade) => trade.status !== 'superseded' && trade.status !== 'voided')
      .map((trade) => ({
        id: trade.id,
        kind: 'trade' as const,
        market: trade.market,
        symbol: trade.symbol,
        occurredAt: trade.occurredAt,
        createdAt: trade.createdAt,
        currency: trade.currency,
        side: trade.side,
        quantity: trade.quantity,
        price: trade.price,
        fee: trade.fee ?? 0,
        tax: trade.tax ?? 0,
      })),
    ...cashDividends
      .filter((dividend) => dividend.status !== 'superseded' && dividend.status !== 'voided')
      .map((dividend) => ({
        id: dividend.id,
        kind: 'cash_dividend' as const,
        market: dividend.market,
        symbol: dividend.symbol,
        occurredAt: dividend.occurredAt,
        createdAt: dividend.createdAt,
        currency: dividend.currency,
        amount: dividend.amount,
      })),
  ]

  return events
    .filter((event) => {
      const date = dateInTaipei(event.occurredAt)
      if (!date || date > options.toDate) return false
      if (options.fromDate) return date > options.fromDate
      return !options.baselineDate || date >= options.baselineDate
    })
    .sort((left, right) =>
      left.occurredAt.localeCompare(right.occurredAt) ||
      (left.createdAt ?? '').localeCompare(right.createdAt ?? '') ||
      left.id.localeCompare(right.id),
    )
}

export function buildAssetSnapshotDetails(
  current: AssetSnapshotValuation,
  previous: AssetSnapshotValuation | null,
  events: readonly AssetSnapshotEventInput[] = [],
  options: AssetSnapshotBreakdownOptions = {},
): AssetSnapshotDetails {
  const dataNotUpdated = [...new Set((options.dataNotUpdated ?? []).filter((item) => item.trim()))]
  const transactions = events.map((event): AssetSnapshotTransaction => ({
    id: event.id,
    kind: event.kind,
    market: event.market,
    symbol: event.symbol.trim().toUpperCase(),
    occurredAt: event.occurredAt,
    ...(event.kind === 'trade' && event.side ? { side: event.side } : {}),
  }))

  if (!previous) {
    if (!options.previousSnapshotAvailable) dataNotUpdated.push('尚無上一筆快照可比較')
    return {
      breakdown: {
        stockPriceChange: null,
        exchangeRateChange: null,
        cashChange: null,
        transactions,
        dataNotUpdated: [...new Set(dataNotUpdated)],
      },
      valuation: current,
    }
  }

  const previousHoldings = new Map(previous.holdings.map((holding) => [holdingKey(holding.market, holding.symbol), holding]))
  const currentHoldings = new Map(current.holdings.map((holding) => [holdingKey(holding.market, holding.symbol), holding]))
  const lastTransactionPrice = new Map(
    [...events]
      .filter((event) => event.kind === 'trade' && Number.isFinite(event.price) && (event.price ?? 0) > 0)
      .map((event) => [holdingKey(event.market, event.symbol), event.price as number]),
  )
  let stockPriceChange = 0
  let stockPriceIncomplete = false

  for (const [key, previousHolding] of previousHoldings) {
    const currentHolding = currentHoldings.get(key)
    if (currentHolding && currentHolding.currency !== previousHolding.currency) {
      stockPriceIncomplete = true
      continue
    }
    const currentPrice = currentHolding?.price ?? lastTransactionPrice.get(key)
    if (currentPrice === undefined) {
      stockPriceIncomplete = true
      continue
    }
    const rate = previousHolding.currency === 'USD' ? previous.usdToTwd : 1
    if (rate === null) {
      stockPriceIncomplete = true
      continue
    }
    stockPriceChange += previousHolding.quantity * (currentPrice - previousHolding.price) * rate
  }

  const hasUsdExposure = hasUsdValuationExposure(previous) || hasUsdValuationExposure(current)
  let exchangeRateChange = 0
  let exchangeRateIncomplete = false
  if (hasUsdExposure) {
    if (previous.usdToTwd === null || current.usdToTwd === null) {
      exchangeRateIncomplete = true
    } else {
      const rateChange = current.usdToTwd - previous.usdToTwd
      for (const [key, previousHolding] of previousHoldings) {
        if (previousHolding.currency !== 'USD') continue
        const currentHolding = currentHoldings.get(key)
        const currentPrice = currentHolding?.price ?? lastTransactionPrice.get(key)
        if (currentPrice === undefined) {
          exchangeRateIncomplete = true
          continue
        }
        exchangeRateChange += previousHolding.quantity * currentPrice * rateChange
      }
      exchangeRateChange += previous.cash.USD * rateChange
    }
  }

  let cashChange = 0
  let cashIncomplete = false
  for (const currency of ['TWD', 'USD'] as const) {
    const tradeCashImpact = events
      .filter((event) => event.kind === 'trade' && event.currency === currency)
      .reduce((total, event) => total + tradeCashImpactInNativeCurrency(event), 0)
    const nonTradeCashChange = current.cash[currency] - previous.cash[currency] - tradeCashImpact
    if (currency === 'TWD') {
      cashChange += nonTradeCashChange
    } else if (nonTradeCashChange !== 0) {
      if (previous.usdToTwd === null) cashIncomplete = true
      else cashChange += nonTradeCashChange * previous.usdToTwd
    }
  }

  if (stockPriceIncomplete) dataNotUpdated.push('部分個股沒有可比較價格')
  if (exchangeRateIncomplete) dataNotUpdated.push('匯率尚未更新')
  if (cashIncomplete) dataNotUpdated.push('美元現金沒有可用匯率')

  return {
    breakdown: {
      stockPriceChange: stockPriceIncomplete ? null : roundMoney(stockPriceChange),
      exchangeRateChange: exchangeRateIncomplete ? null : roundMoney(exchangeRateChange),
      cashChange: cashIncomplete ? null : roundMoney(cashChange),
      transactions,
      dataNotUpdated: [...new Set(dataNotUpdated)],
    },
    valuation: current,
  }
}

export function serializeAssetSnapshotDetails(details: AssetSnapshotDetails): Record<string, unknown> {
  return {
    stock_price_change: details.breakdown.stockPriceChange,
    exchange_rate_change: details.breakdown.exchangeRateChange,
    cash_change: details.breakdown.cashChange,
    transactions: details.breakdown.transactions,
    data_not_updated: details.breakdown.dataNotUpdated,
    valuation: details.valuation,
  }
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
  const details = parseAssetSnapshotDetails(value.change_breakdown)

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
    details,
  }
}

function parseAssetSnapshotDetails(value: unknown): AssetSnapshotDetails | null {
  if (value === null || value === undefined) return null
  if (!isRecord(value)) throw new Error('資產快照拆解資料格式無效')

  const valuation = parseAssetSnapshotValuation(value.valuation)
  const stockPriceChange = nullableNumber(value.stock_price_change)
  const exchangeRateChange = nullableNumber(value.exchange_rate_change)
  const cashChange = nullableNumber(value.cash_change)
  const dataNotUpdated = value.data_not_updated
  const transactions = value.transactions

  if (
    !Array.isArray(dataNotUpdated) || dataNotUpdated.some((item) => typeof item !== 'string') ||
    !Array.isArray(transactions)
  ) {
    throw new Error('資產快照拆解資料格式無效')
  }

  return {
    breakdown: {
      stockPriceChange,
      exchangeRateChange,
      cashChange,
      dataNotUpdated: dataNotUpdated.map((item) => item.trim()).filter(Boolean),
      transactions: transactions.map(parseAssetSnapshotTransaction),
    },
    valuation,
  }
}

function parseAssetSnapshotValuation(value: unknown): AssetSnapshotValuation {
  if (!isRecord(value) || !Array.isArray(value.holdings) || !isRecord(value.cash)) {
    throw new Error('資產快照估值資料格式無效')
  }
  const usdToTwd = nullableNumber(value.usdToTwd)
  const cash = { TWD: Number(value.cash.TWD), USD: Number(value.cash.USD) }
  if (
    (usdToTwd !== null && usdToTwd <= 0) ||
    !Number.isFinite(cash.TWD) || cash.TWD < 0 ||
    !Number.isFinite(cash.USD) || cash.USD < 0
  ) throw new Error('資產快照估值資料格式無效')

  return {
    holdings: value.holdings.map((item) => {
      if (!isRecord(item)) throw new Error('資產快照估值資料格式無效')
      const market = item.market
      const currency = item.currency
      const quantity = Number(item.quantity)
      const price = Number(item.price)
      if (
        (market !== 'TW' && market !== 'US') ||
        (currency !== 'TWD' && currency !== 'USD') ||
        currency !== (market === 'TW' ? 'TWD' : 'USD') ||
        typeof item.symbol !== 'string' || !item.symbol.trim() ||
        !Number.isFinite(quantity) || quantity <= 0 ||
        !Number.isFinite(price) || price <= 0
      ) throw new Error('資產快照估值資料格式無效')
      return {
        market,
        symbol: item.symbol.trim().toUpperCase(),
        quantity,
        price,
        currency,
      }
    }),
    cash,
    usdToTwd,
  }
}

function parseAssetSnapshotTransaction(value: unknown): AssetSnapshotTransaction {
  if (!isRecord(value)) throw new Error('資產快照交易資料格式無效')
  if (
    typeof value.id !== 'string' || !value.id ||
    (value.kind !== 'trade' && value.kind !== 'cash_dividend') ||
    (value.market !== 'TW' && value.market !== 'US') ||
    typeof value.symbol !== 'string' || !value.symbol.trim() ||
    typeof value.occurredAt !== 'string' ||
    (value.side !== undefined && value.side !== 'buy' && value.side !== 'sell')
  ) throw new Error('資產快照交易資料格式無效')
  return {
    id: value.id,
    kind: value.kind,
    market: value.market,
    symbol: value.symbol.trim().toUpperCase(),
    occurredAt: value.occurredAt,
    ...(value.side ? { side: value.side } : {}),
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

function hasUsdValuationExposure(value: AssetSnapshotValuation): boolean {
  return value.cash.USD > 0 || value.holdings.some((holding) => holding.currency === 'USD')
}

function tradeCashImpactInNativeCurrency(event: AssetSnapshotEventInput): number {
  const amount = (event.quantity ?? 0) * (event.price ?? 0)
  const costs = (event.fee ?? 0) + (event.tax ?? 0)
  if (event.side === 'buy') return -(amount + costs)
  if (event.side === 'sell') return amount - costs
  return 0
}

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  if (!Number.isFinite(number)) throw new Error('資產快照拆解資料格式無效')
  return number
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}
