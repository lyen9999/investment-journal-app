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
  fee?: number
  tax?: number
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
  fee: number
  tax: number
  occurredAt: string
}

export function dateInTaipei(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Taipei',
  }).format(date)
}

export function validateInitialDate(value: string, now = new Date()): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('起算日期格式無效')
  }
  const date = new Date(`${value}T00:00:00.000Z`)
  if (date.toISOString().slice(0, 10) !== value) throw new Error('起算日期格式無效')
  if (value > dateInTaipei(now)) throw new Error('起算日期不能晚於今天')
  return value
}

export interface CashDividend {
  id: string
  market: Market
  symbol: string
  amount: number
  currency: Currency
  occurredAt: string
  createdAt: string
  status?: TransactionStatus
  transactionGroupId?: string
  version?: number
  previousVersionId?: string | null
  voidedAt?: string | null
  voidReason?: string | null
}

export interface CashDividendDraft {
  market: Market
  symbol: string
  amount: number
  occurredAt: string
}

export type CorporateEventType = 'stock_dividend' | 'split' | 'reverse_split' | 'ex_right_ex_dividend'

export interface CorporateEvent {
  id: string
  eventType: CorporateEventType
  market: Market
  symbol: string
  shareRatio: number
  cashAmount: number
  currency: Currency
  effectiveAt: string
  createdAt: string
  status?: TransactionStatus
  transactionGroupId?: string
  version?: number
  previousVersionId?: string | null
  voidedAt?: string | null
  voidReason?: string | null
}

export interface CorporateEventDraft {
  eventType: CorporateEventType
  market: Market
  symbol: string
  shareRatio: number
  cashAmount: number
  effectiveAt: string
}

export interface RealizedPnlEntry {
  id: string
  createdAt: string
  market: Market
  symbol: string
  quantity: number
  grossProceeds: number
  netProceeds: number
  costBasis: number
  fee: number
  tax: number
  currency: Currency
  occurredAt: string
  realizedPnl: number
  realizedPnlPercent: number
}

export interface RealizedPnlTotal {
  currency: Currency
  entryCount: number
  grossProceeds: number
  netProceeds: number
  costBasis: number
  fee: number
  tax: number
  realizedPnl: number
  realizedPnlPercent: number | null
}

export interface RealizedPnlReport {
  entries: RealizedPnlEntry[]
  totals: Record<Currency, RealizedPnlTotal>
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
  const fee = nonNegativeTradeCost(trade.fee, '手續費')
  const tax = nonNegativeTradeCost(trade.tax, '交易稅')

  const next: PortfolioState = {
    holdings: portfolio.holdings.map((holding) => ({ ...holding })),
    cash: { ...portfolio.cash },
  }
  const holdingIndex = next.holdings.findIndex(
    (holding) => holding.market === trade.market && holding.symbol === symbol,
  )
  const holding = holdingIndex === -1 ? undefined : next.holdings[holdingIndex]
  const amount = trade.quantity * trade.price
  const totalCost = amount + fee + tax

  if (trade.side === 'buy') {
    if ((next.cash[trade.currency] ?? 0) < totalCost) {
      throw new Error('買入所需現金不足')
    }
    if (holding && holding.currency !== trade.currency) {
      throw new Error('交易幣別與目前持股不一致')
    }

    next.cash[trade.currency] = (next.cash[trade.currency] ?? 0) - totalCost
    if (holding) {
      const oldValue = holding.quantity * holding.averageCost
      holding.quantity += trade.quantity
      holding.averageCost = (oldValue + totalCost) / holding.quantity
    } else {
      next.holdings.push({
        market: trade.market,
        symbol,
        quantity: trade.quantity,
        averageCost: totalCost / trade.quantity,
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
  if (fee + tax > amount) {
    throw new Error('手續費與交易稅不可超過成交金額')
  }

  holding.quantity -= trade.quantity
  next.cash[trade.currency] = (next.cash[trade.currency] ?? 0) + amount - fee - tax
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
    fee: draft.fee,
    tax: draft.tax,
    currency: draft.market === 'TW' ? 'TWD' : 'USD',
  }
}

export function applyCashDividend(
  portfolio: PortfolioState,
  dividend: Pick<CashDividend, 'market' | 'symbol' | 'amount' | 'currency'>,
): PortfolioState {
  if (dividend.market !== 'TW' && dividend.market !== 'US') {
    throw new Error('市場無效')
  }
  if (dividend.currency !== 'TWD' && dividend.currency !== 'USD') {
    throw new Error('股利幣別無效')
  }
  if ((dividend.market === 'TW' && dividend.currency !== 'TWD') || (dividend.market === 'US' && dividend.currency !== 'USD')) {
    throw new Error('市場與股利幣別不一致')
  }
  if (typeof dividend.symbol !== 'string' || !dividend.symbol.trim()) {
    throw new Error('股票代號不可為空白')
  }
  assertPositive(dividend.amount, '現金股利金額')

  return {
    holdings: portfolio.holdings.map((holding) => ({ ...holding })),
    cash: {
      ...portfolio.cash,
      [dividend.currency]: (portfolio.cash[dividend.currency] ?? 0) + dividend.amount,
    },
  }
}

export function applyCorporateEvent(
  portfolio: PortfolioState,
  event: Pick<CorporateEvent, 'eventType' | 'market' | 'symbol' | 'shareRatio' | 'cashAmount' | 'currency'>,
): PortfolioState {
  if (!['stock_dividend', 'split', 'reverse_split', 'ex_right_ex_dividend'].includes(event.eventType)) {
    throw new Error('企業事件類型無效')
  }
  if (event.market !== 'TW' && event.market !== 'US') {
    throw new Error('市場無效')
  }
  if (event.currency !== 'TWD' && event.currency !== 'USD') {
    throw new Error('企業事件幣別無效')
  }
  if ((event.market === 'TW' && event.currency !== 'TWD') || (event.market === 'US' && event.currency !== 'USD')) {
    throw new Error('市場與企業事件幣別不一致')
  }
  if (typeof event.symbol !== 'string' || !event.symbol.trim()) {
    throw new Error('股票代號不可為空白')
  }

  const shareRatio = event.shareRatio
  const cashAmount = event.cashAmount
  assertNonNegative(shareRatio, '企業事件股數比例')
  assertNonNegative(cashAmount, '企業事件現金金額')
  if (event.eventType === 'stock_dividend' && shareRatio <= 0) {
    throw new Error('股票股利比例必須大於 0')
  }
  if (event.eventType === 'split' && shareRatio <= 1) {
    throw new Error('拆股比例必須大於 1')
  }
  if (event.eventType === 'reverse_split' && (shareRatio <= 0 || shareRatio >= 1)) {
    throw new Error('合併比例必須介於 0 和 1 之間')
  }
  if (event.eventType !== 'ex_right_ex_dividend' && cashAmount !== 0) {
    throw new Error('只有除權息可以記錄現金金額')
  }
  if (event.eventType === 'ex_right_ex_dividend' && shareRatio === 0 && cashAmount === 0) {
    throw new Error('除權息至少要有股數比例或現金金額')
  }

  const next: PortfolioState = {
    holdings: portfolio.holdings.map((holding) => ({ ...holding })),
    cash: { ...portfolio.cash },
  }
  const symbol = event.symbol.trim().toUpperCase()
  const holding = next.holdings.find(
    (item) => item.market === event.market && item.symbol === symbol,
  )
  if (!holding) return next
  if (holding.currency !== event.currency) {
    throw new Error('企業事件幣別與目前持股不一致')
  }

  const shareMultiplier = event.eventType === 'split' || event.eventType === 'reverse_split'
    ? shareRatio
    : 1 + shareRatio
  holding.quantity *= shareMultiplier
  holding.averageCost /= shareMultiplier
  if (cashAmount > 0) next.cash[event.currency] = (next.cash[event.currency] ?? 0) + cashAmount
  return next
}

export function calculateRealizedPnl(
  initialPortfolio: PortfolioState,
  transactions: TransactionRecord[],
  baselineAt?: string | null,
  corporateEvents: CorporateEvent[] = [],
): RealizedPnlReport {
  const totals: Record<Currency, RealizedPnlTotal> = {
    TWD: emptyRealizedPnlTotal('TWD'),
    USD: emptyRealizedPnlTotal('USD'),
  }
  const entries: RealizedPnlEntry[] = []
  let currentPortfolio = initialPortfolio

  for (const item of orderedLedgerEvents(transactions, [], corporateEvents, baselineAt)) {
    if (item.kind === 'corporate_event') {
      currentPortfolio = applyCorporateEvent(currentPortfolio, item.event)
      continue
    }
    if (item.kind !== 'trade') continue

    const transaction = item.event

    const symbol = transaction.symbol.trim().toUpperCase()
    if (transaction.side === 'sell') {
      const holding = currentPortfolio.holdings.find(
        (item) => item.market === transaction.market && item.symbol === symbol,
      )
      if (!holding) {
        currentPortfolio = applyTrade(currentPortfolio, transaction)
        continue
      }

      const fee = nonNegativeTradeCost(transaction.fee, '手續費')
      const tax = nonNegativeTradeCost(transaction.tax, '交易稅')
      const grossProceeds = transaction.quantity * transaction.price
      const costBasis = transaction.quantity * holding.averageCost
      const netProceeds = grossProceeds - fee - tax
      const realizedPnl = netProceeds - costBasis
      const entry: RealizedPnlEntry = {
        id: transaction.id,
        createdAt: transaction.createdAt,
        market: transaction.market,
        symbol,
        quantity: transaction.quantity,
        grossProceeds,
        netProceeds,
        costBasis,
        fee,
        tax,
        currency: transaction.currency,
        occurredAt: transaction.occurredAt,
        realizedPnl,
        realizedPnlPercent: (realizedPnl / costBasis) * 100,
      }
      entries.push(entry)

      const total = totals[transaction.currency]
      total.entryCount += 1
      total.grossProceeds += grossProceeds
      total.netProceeds += netProceeds
      total.costBasis += costBasis
      total.fee += fee
      total.tax += tax
      total.realizedPnl += realizedPnl
    }

    currentPortfolio = applyTrade(currentPortfolio, transaction)
  }

  for (const total of Object.values(totals)) {
    total.realizedPnlPercent = total.costBasis > 0
      ? (total.realizedPnl / total.costBasis) * 100
      : null
  }

  return {
    entries: entries.sort(compareTransactionsDesc),
    totals,
  }
}

export function replayTrades(
  initialPortfolio: PortfolioState,
  transactions: TransactionRecord[],
  cashDividends: CashDividend[] = [],
  baselineAt?: string | null,
  corporateEvents: CorporateEvent[] = [],
): PortfolioState {
  return orderedLedgerEvents(transactions, cashDividends, corporateEvents, baselineAt)
    .reduce<PortfolioState>((state, item) => {
      if (item.kind === 'trade') return applyTrade(state, item.event)
      if (item.kind === 'cash_dividend') return applyCashDividend(state, item.event)
      return applyCorporateEvent(state, item.event)
    }, initialPortfolio)
}

function orderedActiveTransactions(transactions: TransactionRecord[]): TransactionRecord[] {
  return transactions
    .filter((transaction) => transaction.status !== 'superseded' && transaction.status !== 'voided')
    .sort(compareChronologicalAsc)
}

type ChronologicalRecord = Pick<TransactionRecord, 'id' | 'occurredAt' | 'createdAt'>

type ReplayEvent =
  | { kind: 'trade'; event: TransactionRecord; occurredAt: string; createdAt: string; id: string }
  | { kind: 'cash_dividend'; event: CashDividend; occurredAt: string; createdAt: string; id: string }
  | { kind: 'corporate_event'; event: CorporateEvent; occurredAt: string; createdAt: string; id: string }

function orderedLedgerEvents(
  transactions: TransactionRecord[],
  cashDividends: CashDividend[],
  corporateEvents: CorporateEvent[],
  baselineAt?: string | null,
): ReplayEvent[] {
  return [
    ...orderedActiveTransactions(transactions)
      .filter((transaction) => !isBeforeBaseline(transaction.occurredAt, baselineAt))
      .map((transaction) => ({ kind: 'trade' as const, event: transaction, occurredAt: transaction.occurredAt, createdAt: transaction.createdAt, id: transaction.id })),
    ...cashDividends
      .filter((dividend) => dividend.status !== 'superseded' && dividend.status !== 'voided')
      .filter((dividend) => !isBeforeBaseline(dividend.occurredAt, baselineAt))
      .map((dividend) => ({ kind: 'cash_dividend' as const, event: dividend, occurredAt: dividend.occurredAt, createdAt: dividend.createdAt, id: dividend.id })),
    ...corporateEvents
      .filter((event) => event.status !== 'superseded' && event.status !== 'voided')
      .filter((event) => !isBeforeBaseline(event.effectiveAt, baselineAt))
      .map((event) => ({ kind: 'corporate_event' as const, event, occurredAt: event.effectiveAt, createdAt: event.createdAt, id: event.id })),
  ].sort(compareChronologicalAsc)
}

function compareChronologicalAsc(left: ChronologicalRecord, right: ChronologicalRecord): number {
  return left.occurredAt.localeCompare(right.occurredAt) ||
    left.createdAt.localeCompare(right.createdAt) ||
    left.id.localeCompare(right.id)
}

function compareTransactionsDesc(left: ChronologicalRecord, right: ChronologicalRecord): number {
  return compareChronologicalAsc(right, left)
}

function emptyRealizedPnlTotal(currency: Currency): RealizedPnlTotal {
  return {
    currency,
    entryCount: 0,
    grossProceeds: 0,
    netProceeds: 0,
    costBasis: 0,
    fee: 0,
    tax: 0,
    realizedPnl: 0,
    realizedPnlPercent: null,
  }
}

export function assertTradeAtOrAfterBaseline(
  occurredAt: string,
  baselineAt?: string | null,
): void {
  if (isBeforeBaseline(occurredAt, baselineAt)) {
    throw new Error('交易日期早於投資組合起算時間，請改用觀察筆記。')
  }
}

export function assertCorporateEventAtOrAfterBaseline(
  effectiveAt: string,
  baselineAt?: string | null,
): void {
  if (isBeforeBaseline(effectiveAt, baselineAt)) {
    throw new Error('企業事件生效日早於投資組合起算時間，請改用觀察筆記。')
  }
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

function nonNegativeTradeCost(value: number | undefined, label: string): number {
  const cost = value ?? 0
  assertNonNegative(cost, label)
  return cost
}

function isBeforeBaseline(occurredAt: string, baselineAt: string | null | undefined): boolean {
  if (!baselineAt) return false
  if (/^\d{4}-\d{2}-\d{2}$/.test(baselineAt)) return dateInTaipei(occurredAt) < baselineAt

  const eventTimestamp = Date.parse(occurredAt)
  const baselineTimestamp = Date.parse(baselineAt)
  return Number.isFinite(eventTimestamp) && Number.isFinite(baselineTimestamp) && eventTimestamp < baselineTimestamp
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null
}
