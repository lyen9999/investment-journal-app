export type Currency = 'TWD' | 'USD'
export type Market = 'TW' | 'US'
export type TradeSide = 'buy' | 'sell'
export type TransactionStatus = 'active' | 'superseded' | 'voided'

export interface Holding {
  market: Market
  symbol: string
  quantity: number
  averageCost: number
  currency: Currency
}

export interface PortfolioState {
  holdings: Holding[]
  cash: Record<Currency, number>
}

export interface Trade {
  side: TradeSide
  market: Market
  symbol: string
  quantity: number
  price: number
  currency: Currency
}

export interface TransactionRecord extends Trade {
  id: string
  occurredAt: string
  createdAt: string
  status?: TransactionStatus
  transactionGroupId?: string
  version?: number
  previousVersionId?: string | null
  voidedAt?: string | null
  voidReason?: string | null
}

export interface TradeDraft {
  side: TradeSide
  market: Market
  symbol: string
  quantity: number
  price: number
  occurredAt: string
}

export interface PortfolioSummaryOptions {
  displayCurrency: Currency
  prices: Record<string, number>
  usdToTwd: number
}

export interface CalculatedHolding extends Holding {
  currentPrice: number
  marketValue: number
  cost: number
  unrealizedPnl: number
  displayMarketValue: number
  allocation: number
}

export interface PortfolioSummary {
  displayCurrency: Currency
  holdings: CalculatedHolding[]
  stockValue: number
  cashValue: number
  totalValue: number
  totalUnrealizedPnl: number
  stockAllocation: number | null
  cashAllocation: number | null
}

export function emptyPortfolio(
  initialCash: Partial<Record<Currency, number>> = {},
): PortfolioState {
  const twd = initialCash.TWD ?? 0
  const usd = initialCash.USD ?? 0
  assertNonNegative(twd, '初始台幣現金')
  assertNonNegative(usd, '初始美元現金')

  return {
    holdings: [],
    cash: {
      TWD: twd,
      USD: usd,
    },
  }
}

export function parsePortfolioState(value: unknown): PortfolioState {
  if (!isRecord(value) || !Array.isArray(value.holdings) || !isRecord(value.cash)) {
    throw new Error('雲端投資組合資料格式無效')
  }

  const holdings = value.holdings.map((item) => {
    if (!isRecord(item)) throw new Error('雲端持股資料格式無效')

    const holding = {
      market: item.market,
      symbol: item.symbol,
      quantity: item.quantity,
      averageCost: item.averageCost,
      currency: item.currency,
    }

    if (
      (holding.market !== 'TW' && holding.market !== 'US') ||
      typeof holding.symbol !== 'string' ||
      !holding.symbol.trim() ||
      (holding.currency !== 'TWD' && holding.currency !== 'USD') ||
      (holding.market === 'TW' && holding.currency !== 'TWD') ||
      (holding.market === 'US' && holding.currency !== 'USD') ||
      typeof holding.quantity !== 'number' ||
      typeof holding.averageCost !== 'number'
    ) {
      throw new Error('雲端持股資料格式無效')
    }

    assertPositive(holding.quantity, '持股股數')
    assertPositive(holding.averageCost, '持股平均成本')
    return { ...holding, symbol: holding.symbol.trim().toUpperCase() }
  })

  const cash = {
    TWD: value.cash.TWD,
    USD: value.cash.USD,
  }

  if (typeof cash.TWD !== 'number' || typeof cash.USD !== 'number') {
    throw new Error('雲端現金資料格式無效')
  }
  assertNonNegative(cash.TWD, '雲端台幣現金')
  assertNonNegative(cash.USD, '雲端美元現金')

  return { holdings, cash }
}

export function applyTrade(
  portfolio: PortfolioState,
  trade: Trade,
): PortfolioState {
  if (trade.side !== 'buy' && trade.side !== 'sell') {
    throw new Error('交易方向無效')
  }
  if (trade.market !== 'TW' && trade.market !== 'US') {
    throw new Error('市場無效')
  }
  if (trade.currency !== 'TWD' && trade.currency !== 'USD') {
    throw new Error('交易幣別無效')
  }
  if (typeof trade.symbol !== 'string' || !trade.symbol.trim()) {
    throw new Error('股票代號不可為空白')
  }

  const symbol = trade.symbol.trim().toUpperCase()
  assertPositive(trade.quantity, '股數')
  assertPositive(trade.price, '價格')

  const next: PortfolioState = {
    holdings: portfolio.holdings.map((holding) => ({ ...holding })),
    cash: { ...portfolio.cash },
  }
  const holdingIndex = next.holdings.findIndex(
    (holding) => holding.market === trade.market && holding.symbol === symbol,
  )
  const holding = holdingIndex === -1 ? undefined : next.holdings[holdingIndex]
  const amount = trade.quantity * trade.price

  if (trade.side === 'buy') {
    if ((next.cash[trade.currency] ?? 0) < amount) {
      throw new Error('買入所需現金不足')
    }
    if (holding && holding.currency !== trade.currency) {
      throw new Error('交易幣別與目前持股不一致')
    }

    next.cash[trade.currency] = (next.cash[trade.currency] ?? 0) - amount
    if (holding) {
      const oldValue = holding.quantity * holding.averageCost
      holding.quantity += trade.quantity
      holding.averageCost = (oldValue + amount) / holding.quantity
    } else {
      next.holdings.push({
        market: trade.market,
        symbol,
        quantity: trade.quantity,
        averageCost: trade.price,
        currency: trade.currency,
      })
    }
    return next
  }

  if (!holding) {
    throw new Error('找不到要賣出的持股')
  }
  if (holding.currency !== trade.currency) {
    throw new Error('交易幣別與目前持股不一致')
  }
  if (trade.quantity > holding.quantity) {
    throw new Error('賣出股數不可超過目前持股')
  }

  holding.quantity -= trade.quantity
  next.cash[trade.currency] = (next.cash[trade.currency] ?? 0) + amount
  if (holding.quantity === 0) {
    next.holdings.splice(holdingIndex, 1)
  }
  return next
}

export function tradeFromDraft(draft: TradeDraft): Trade {
  return {
    side: draft.side,
    market: draft.market,
    symbol: draft.symbol.trim().toUpperCase(),
    quantity: draft.quantity,
    price: draft.price,
    currency: draft.market === 'TW' ? 'TWD' : 'USD',
  }
}

export function replayTrades(
  initialPortfolio: PortfolioState,
  transactions: TransactionRecord[],
): PortfolioState {
  return [...transactions]
    .filter((transaction) => transaction.status !== 'superseded' && transaction.status !== 'voided')
    .sort((left, right) =>
      left.occurredAt.localeCompare(right.occurredAt) ||
      left.createdAt.localeCompare(right.createdAt) ||
      left.id.localeCompare(right.id),
    )
    .reduce<PortfolioState>((state, transaction) => applyTrade(state, transaction), initialPortfolio)
}

export function calculateUnrealizedPnl(
  holding: Holding,
  currentPrice: number,
): number {
  assertPositive(currentPrice, '現價')
  return (currentPrice - holding.averageCost) * holding.quantity
}

export function calculatePortfolioSummary(
  portfolio: PortfolioState,
  options: PortfolioSummaryOptions,
): PortfolioSummary {
  const holdings = portfolio.holdings.map((holding) => {
    const currentPrice = options.prices[holdingKey(holding.market, holding.symbol)]
    if (currentPrice === undefined) {
      throw new Error(`缺少 ${holding.market}:${holding.symbol} 最新價格`)
    }

    assertPositive(currentPrice, '最新價格')
    const marketValue = holding.quantity * currentPrice
    const cost = holding.quantity * holding.averageCost

    return {
      ...holding,
      currentPrice,
      marketValue,
      cost,
      unrealizedPnl: calculateUnrealizedPnl(holding, currentPrice),
      displayMarketValue: convertAmount(
        marketValue,
        holding.currency,
        options.displayCurrency,
        options.usdToTwd,
      ),
      allocation: 0,
    }
  })

  const stockValue = holdings.reduce(
    (total, holding) => total + holding.displayMarketValue,
    0,
  )
  const cashValue =
    convertAmount(
      portfolio.cash.TWD,
      'TWD',
      options.displayCurrency,
      options.usdToTwd,
    ) +
    convertAmount(
      portfolio.cash.USD,
      'USD',
      options.displayCurrency,
      options.usdToTwd,
    )
  const totalValue = stockValue + cashValue
  const totalUnrealizedPnl = holdings.reduce(
    (total, holding) => total + convertAmount(
      holding.unrealizedPnl,
      holding.currency,
      options.displayCurrency,
      options.usdToTwd,
    ),
    0,
  )

  return {
    displayCurrency: options.displayCurrency,
    holdings: holdings.map((holding) => ({
      ...holding,
      allocation: totalValue > 0 ? holding.displayMarketValue / totalValue : 0,
    })),
    stockValue,
    cashValue,
    totalValue,
    totalUnrealizedPnl,
    stockAllocation: totalValue > 0 ? stockValue / totalValue : null,
    cashAllocation: totalValue > 0 ? cashValue / totalValue : null,
  }
}

export function holdingKey(market: Market, symbol: string): string {
  return `${market}:${symbol.trim().toUpperCase()}`
}

export function convertAmount(
  amount: number,
  from: Currency,
  to: Currency,
  usdToTwd: number,
): number {
  if (from === to) return amount
  assertPositive(usdToTwd, '匯率')
  return from === 'USD' ? amount * usdToTwd : amount / usdToTwd
}

function assertPositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label}必須大於 0`)
  }
}

function assertNonNegative(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${label}不可小於 0`)
  }
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null
}
