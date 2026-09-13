import assert from 'node:assert/strict'
import {
  applyTrade,
  calculatePortfolioSummary,
  calculateUnrealizedPnl,
  emptyPortfolio,
  replayTrades,
  type TransactionRecord,
} from '../app/utils/portfolio.ts'
import {
  calculateGoalProgress,
  calculateGoalRemaining,
  normalizeGoalDraft,
} from '../app/utils/goals.ts'
import {
  evaluateWatchCondition,
  normalizeWatchConditionDraft,
  toWatchConditionInsertFields,
  type WatchConditionState,
} from '../app/utils/watch-conditions.ts'
import { parseAssetSnapshotRow } from '../app/utils/asset-snapshots.ts'
import { parseExchangeRateData } from '../app/utils/exchange-rate.ts'
import {
  getDailyDataFreshness,
  getTimestampFreshness,
  isTimestampBefore,
  NEWS_STALE_AFTER_MS,
} from '../app/utils/data-freshness.ts'
import { selectQuoteSources } from '../app/utils/market-sources.ts'
import { parseDataDate, parsePrice, hasCompleteQuoteData } from '../server/utils/quotes.ts'
import { createRateLimiter } from '../server/utils/rate-limit.ts'
import {
  isCompleteMarketSnapshot,
  calculateMarketBreadthFromRows,
  calculateSp500BreadthFromYahooResults,
  mergeMarketSnapshot,
  parseSp500ConstituentSymbols,
  parseMarketBreadthRow,
  toMarketBackgroundData,
  type MarketSnapshotRow,
} from '../server/utils/market-background.ts'
import {
  buildQuoteMaps,
  dailyBatchStatus,
  missingQuoteKeys,
} from '../server/utils/daily-batch.ts'

assert.equal(parseDataDate('2026/08/27'), '2026-08-27')
assert.equal(parseDataDate('1150827'), '2026-08-27')
assert.equal(parsePrice('1,234.50'), 1234.5)
assert.equal(parsePrice('--'), null)
assert.deepEqual(parseMarketBreadthRow({ '出表日期': '1150904', '類型': '整體市場', '上漲': '1,020', '下跌': '640', '持平': 35 }), {
  advancing: 1020,
  declining: 640,
  unchanged: 35,
})
assert.equal(parseMarketBreadthRow({ '上漲': '1,020', '下跌': '640' }), null)
assert.deepEqual(calculateMarketBreadthFromRows([
  { Date: '1150904', Change: '+1.20' },
  { Date: '1150904', Change: '-0.50' },
  { Date: '1150904', Change: '0.0000' },
  { Date: '1150903', Change: '+99.00' },
  { Date: '1150904', Change: '無法比較' },
], 'twse_calculated'), {
  value: 0,
  dataDate: '2026-09-04',
  source: 'twse_calculated',
  breadth: { advancing: 1, declining: 1, unchanged: 1 },
})
assert.deepEqual(parseSp500ConstituentSymbols(`
  || {{NyseSymbol|BRK.B}}
  || {{NasdaqSymbol|AAPL}}
  || {{BZX link|CBOE}}
  || {{NyseSymbol|BRK.B}}
`), ['BRK-B', 'AAPL', 'CBOE'])
assert.deepEqual(calculateSp500BreadthFromYahooResults([
  {
    symbol: 'AAPL',
    response: [{
      timestamp: [Date.parse('2026-09-03T20:00:00.000Z') / 1_000, Date.parse('2026-09-04T20:00:00.000Z') / 1_000],
      indicators: { quote: [{ close: [100, 101] }] },
    }],
  },
  {
    symbol: 'MSFT',
    response: [{
      timestamp: [Date.parse('2026-09-03T20:00:00.000Z') / 1_000, Date.parse('2026-09-04T20:00:00.000Z') / 1_000],
      indicators: { quote: [{ close: [100, 99] }] },
    }],
  },
  {
    symbol: 'GOOG',
    response: [{
      timestamp: [Date.parse('2026-09-03T20:00:00.000Z') / 1_000, Date.parse('2026-09-04T20:00:00.000Z') / 1_000],
      indicators: { quote: [{ close: [100, 100] }] },
    }],
  },
], 3, new Date('2026-09-05T12:00:00.000Z')), {
  value: 0,
  dataDate: '2026-09-04',
  source: 'sp500_constituents_yahoo',
  breadth: { advancing: 1, declining: 1, unchanged: 1 },
})
assert.deepEqual(
  parseExchangeRateData({
    snapshotDate: '2026-09-03',
    usdToTwd: '31.757562',
    rateDate: '2026-09-03',
    source: 'ExchangeRate-API',
    fetchedAt: '2026-09-03T01:00:00.000Z',
    warning: '先沿用最近保存的匯率。',
  }),
  {
    snapshotDate: '2026-09-03',
    usdToTwd: 31.757562,
    rateDate: '2026-09-03',
    source: 'ExchangeRate-API',
    fetchedAt: '2026-09-03T01:00:00.000Z',
    warning: '先沿用最近保存的匯率。',
  },
)
assert.throws(
  () => parseExchangeRateData({ usdToTwd: 0, source: 'test' }),
  /匯率資料格式無效/,
)
const freshnessNow = new Date('2026-09-07T12:00:00.000Z')
assert.equal(getDailyDataFreshness('2026-09-04', { now: freshnessNow }), 'fresh')
assert.equal(getDailyDataFreshness('2026-09-03', { now: freshnessNow }), 'stale')
assert.equal(getTimestampFreshness('2026-09-07T06:00:00.000Z', NEWS_STALE_AFTER_MS, freshnessNow.getTime()), 'fresh')
assert.equal(getTimestampFreshness('2026-09-07T05:59:59.000Z', NEWS_STALE_AFTER_MS, freshnessNow.getTime()), 'stale')
assert.equal(isTimestampBefore('2026-09-07T05:00:00.000Z', '2026-09-07T06:00:00.000Z'), true)
assert.deepEqual(selectQuoteSources({ 'TW:2330': 'Fugle', 'US:VIXCLS': 'FRED' }, ['TW:2330']), { 'TW:2330': 'Fugle' })
assert.equal(hasCompleteQuoteData({ key: 'TW:2330', price: 1_000, dataDate: '2026-08-27', source: 'Fugle' }), true)
assert.equal(hasCompleteQuoteData({ key: 'TW:2330', price: 1_000, dataDate: null, source: 'Fugle' }), false)
const quoteMaps = buildQuoteMaps([
  { key: 'TW:2330', price: 1_000, dataDate: '2026-08-27', source: 'Fugle' },
  { key: 'US:VOO', price: 800, dataDate: null, source: 'Yahoo Finance（yfinance）' },
])
assert.deepEqual(quoteMaps.prices, { 'TW:2330': 1_000 })
assert.deepEqual(missingQuoteKeys({
  holdings: [
    { market: 'TW', symbol: '2330', quantity: 1, averageCost: 900, currency: 'TWD' },
    { market: 'US', symbol: 'VOO', quantity: 1, averageCost: 800, currency: 'USD' },
  ],
  cash: { TWD: 0, USD: 0 },
}, new Map([
  ['TW:2330', { key: 'TW:2330', price: 1_000, dataDate: '2026-08-27', source: 'Fugle' }],
  ['US:VOO', { key: 'US:VOO', price: 800, dataDate: null, source: 'Yahoo Finance（yfinance）' }],
])), ['US:VOO'])
assert.equal(dailyBatchStatus({ processed: 1, success: 1, partial: 0, failed: 0 }), 'success')
assert.equal(dailyBatchStatus({ processed: 1, success: 0, partial: 1, failed: 0 }), 'partial')
assert.equal(dailyBatchStatus({ processed: 1, success: 0, partial: 0, failed: 1 }), 'failed')

const marketSnapshot: MarketSnapshotRow = {
  snapshot_date: '2026-09-02',
  fetched_at: '2026-09-02T08:00:00.000Z',
  taiwan_value: 23_400,
  taiwan_data_date: '2026-09-01',
  taiwan_source: 'yahoo',
  taiwan_status: 'ok',
  sp500_value: null,
  sp500_data_date: null,
  sp500_source: null,
  sp500_status: 'unavailable',
  nasdaq100_value: 21_000,
  nasdaq100_data_date: '2026-09-01',
  nasdaq100_source: 'yahoo',
  nasdaq100_status: 'ok',
  vix_value: 18.2,
  vix_data_date: '2026-09-01',
  vix_source: 'fred',
  vix_status: 'ok',
  breadth_net: 380,
  breadth_advancing: 1020,
  breadth_declining: 640,
  breadth_unchanged: 35,
  breadth_data_date: '2026-09-01',
  breadth_source: 'twse',
  breadth_status: 'ok',
  sp500_breadth_net: null,
  sp500_breadth_advancing: null,
  sp500_breadth_declining: null,
  sp500_breadth_unchanged: null,
  sp500_breadth_data_date: null,
  sp500_breadth_source: null,
  sp500_breadth_status: 'unavailable',
}
const upgradedMarketSnapshot = mergeMarketSnapshot(
  marketSnapshot,
  '2026-09-02',
  {
    taiwan: { value: 23_450, dataDate: '2026-09-01', source: 'twse' },
    sp500: { value: 6_450, dataDate: '2026-09-02', source: 'fred' },
    sp500Breadth: {
      value: 0,
      dataDate: '2026-09-02',
      source: 'sp500_constituents_yahoo',
      breadth: { advancing: 210, declining: 210, unchanged: 82 },
    },
  },
  '2026-09-02T09:00:00.000Z',
)
assert.equal(upgradedMarketSnapshot.row.taiwan_source, 'twse')
assert.equal(upgradedMarketSnapshot.row.sp500_value, 6_450)
assert.equal(
  mergeMarketSnapshot(upgradedMarketSnapshot.row, '2026-09-02', {
    taiwan: { value: 23_300, dataDate: '2026-08-31', source: 'yahoo' },
  }, '2026-09-02T10:00:00.000Z').row.taiwan_value,
  23_450,
)
const marketNow = new Date('2026-09-02T12:00:00.000Z')
assert.equal(isCompleteMarketSnapshot(upgradedMarketSnapshot.row, marketNow), true)
const marketData = toMarketBackgroundData(
  { ...upgradedMarketSnapshot.row, vix_status: 'ok' },
  [{ ...marketSnapshot, taiwan_value: 23_300, taiwan_data_date: '2026-08-29' }],
  {},
  marketNow,
)
assert.equal(marketData.indicators.taiwan.source, '臺灣證交所 OpenAPI')
assert.equal(marketData.indicators.taiwan.change, 150)
assert.deepEqual(marketData.indicators.breadth.breadth, { advancing: 1020, declining: 640, unchanged: 35 })
assert.equal(marketData.indicators.breadth.value, 380)
assert.deepEqual(marketData.indicators.sp500Breadth.breadth, { advancing: 210, declining: 210, unchanged: 82 })
assert.equal(marketData.indicators.sp500Breadth.source, 'S&P 500 成分股清單＋Yahoo Finance')
const staleBreadthData = toMarketBackgroundData(
  { ...upgradedMarketSnapshot.row, breadth_data_date: '2026-06-05' },
  [],
  {},
  marketNow,
)
assert.equal(staleBreadthData.indicators.breadth.status, 'stale')
assert.equal(staleBreadthData.indicators.breadth.value, 380)
assert.equal(staleBreadthData.indicators.breadth.dataDate, '2026-06-05')
assert.equal(staleBreadthData.complete, false)

const rateLimiter = createRateLimiter({ maxRequests: 2, windowMs: 1_000 })
assert.equal(rateLimiter.check('test-client', 10_000).allowed, true)
assert.equal(rateLimiter.check('test-client', 10_001).allowed, true)
assert.equal(rateLimiter.check('test-client', 10_002).allowed, false)
assert.equal(rateLimiter.check('test-client', 11_000).allowed, true)

let portfolio = emptyPortfolio({ TWD: 10_000 })

portfolio = applyTrade(portfolio, {
  side: 'buy',
  market: 'TW',
  symbol: '2330',
  quantity: 10,
  price: 100,
  currency: 'TWD',
})

portfolio = applyTrade(portfolio, {
  side: 'buy',
  market: 'TW',
  symbol: ' 2330 ',
  quantity: 10,
  price: 120,
  currency: 'TWD',
})

assert.equal(portfolio.cash.TWD, 7_800)
assert.equal(portfolio.holdings[0]?.symbol, '2330')
assert.equal(portfolio.holdings[0]?.quantity, 20)
assert.equal(portfolio.holdings[0]?.averageCost, 110)

portfolio = applyTrade(portfolio, {
  side: 'sell',
  market: 'TW',
  symbol: '2330',
  quantity: 5,
  price: 130,
  currency: 'TWD',
})

const holding = portfolio.holdings[0]
assert.equal(portfolio.cash.TWD, 8_450)
assert.equal(holding?.quantity, 15)
assert.equal(holding?.averageCost, 110)
assert.equal(calculateUnrealizedPnl(holding!, 120), 150)

assert.throws(
  () =>
    applyTrade(portfolio, {
      side: 'sell',
      market: 'TW',
      symbol: '2330',
      quantity: 16,
      price: 130,
      currency: 'TWD',
    }),
  /賣出股數不可超過目前持股/,
)

assert.throws(
  () =>
    applyTrade(portfolio, {
      side: 'buy',
      market: 'TW',
      symbol: '2317',
      quantity: 100,
      price: 100,
      currency: 'TWD',
    }),
  /買入所需現金不足/,
)

const summary = calculatePortfolioSummary(
  {
    holdings: [
      {
        market: 'TW',
        symbol: '2330',
        quantity: 10,
        averageCost: 100,
        currency: 'TWD',
      },
      {
        market: 'US',
        symbol: 'VOO',
        quantity: 2,
        averageCost: 100,
        currency: 'USD',
      },
    ],
    cash: { TWD: 500, USD: 100 },
  },
  {
    displayCurrency: 'TWD',
    prices: { 'TW:2330': 120, 'US:VOO': 110 },
    usdToTwd: 30,
  },
)

assert.equal(summary.stockValue, 7_800)
assert.equal(summary.cashValue, 3_500)
assert.equal(summary.totalValue, 11_300)
assert.equal(summary.totalUnrealizedPnl, 800)
assert.equal(summary.holdings[1]?.marketValue, 220)
assert.equal(summary.holdings[1]?.displayMarketValue, 6_600)
assert.equal(summary.holdings[1]?.unrealizedPnl, 20)
const usdSummary = calculatePortfolioSummary(
  {
    holdings: [
      {
        market: 'TW',
        symbol: '2330',
        quantity: 10,
        averageCost: 100,
        currency: 'TWD',
      },
      {
        market: 'US',
        symbol: 'VOO',
        quantity: 2,
        averageCost: 100,
        currency: 'USD',
      },
    ],
    cash: { TWD: 500, USD: 100 },
  },
  {
    displayCurrency: 'USD',
    prices: { 'TW:2330': 120, 'US:VOO': 110 },
    usdToTwd: 30,
  },
)
assert.equal(usdSummary.displayCurrency, 'USD')
assert.ok(Math.abs(usdSummary.totalValue - 376.6666666666667) < 1e-9)
assert.equal(usdSummary.holdings[0]?.displayMarketValue, 40)
assert.throws(
  () =>
    calculatePortfolioSummary(
      {
        holdings: [
          {
            market: 'TW',
            symbol: '2330',
            quantity: 10,
            averageCost: 100,
            currency: 'TWD',
          },
        ],
        cash: { TWD: 0, USD: 0 },
      },
      { displayCurrency: 'TWD', prices: {}, usdToTwd: 30 },
    ),
  /缺少 TW:2330 最新價格/,
)

const initialPortfolio = emptyPortfolio({ TWD: 10_000 })
const replayedTransactions: TransactionRecord[] = [
  {
    id: 'sell-second', side: 'sell', market: 'TW', symbol: '2330', quantity: 5, price: 120, currency: 'TWD', occurredAt: '2026-08-20T02:00:00.000Z', createdAt: '2026-08-20T02:00:00.000Z',
  },
  {
    id: 'buy-first', side: 'buy', market: 'TW', symbol: '2330', quantity: 10, price: 100, currency: 'TWD', occurredAt: '2026-08-19T02:00:00.000Z', createdAt: '2026-08-19T02:00:00.000Z',
  },
]
const replayedPortfolio = replayTrades(initialPortfolio, replayedTransactions)
assert.equal(replayedPortfolio.cash.TWD, 9_600)
assert.equal(replayedPortfolio.holdings[0]?.quantity, 5)

assert.throws(
  () => replayTrades(initialPortfolio, replayedTransactions.filter((trade) => trade.id !== 'buy-first')),
  /找不到要賣出的持股/,
)

const versionedTransactions: TransactionRecord[] = [
  {
    id: 'buy-v1',
    side: 'buy',
    market: 'TW',
    symbol: '2330',
    quantity: 10,
    price: 100,
    currency: 'TWD',
    occurredAt: '2026-08-19T02:00:00.000Z',
    createdAt: '2026-08-19T02:00:00.000Z',
    status: 'superseded',
    transactionGroupId: 'trade-group-1',
    version: 1,
  },
  {
    id: 'buy-v2',
    side: 'buy',
    market: 'TW',
    symbol: '2330',
    quantity: 10,
    price: 120,
    currency: 'TWD',
    occurredAt: '2026-08-19T02:00:00.000Z',
    createdAt: '2026-08-20T02:00:00.000Z',
    status: 'active',
    transactionGroupId: 'trade-group-1',
    version: 2,
  },
  {
    id: 'sell-voided',
    side: 'sell',
    market: 'TW',
    symbol: '2330',
    quantity: 5,
    price: 130,
    currency: 'TWD',
    occurredAt: '2026-08-21T02:00:00.000Z',
    createdAt: '2026-08-21T02:00:00.000Z',
    status: 'voided',
    transactionGroupId: 'trade-group-2',
    version: 1,
  },
]
const versionedPortfolio = replayTrades(initialPortfolio, versionedTransactions)
assert.equal(versionedPortfolio.cash.TWD, 8_800)
assert.equal(versionedPortfolio.holdings[0]?.quantity, 10)

assert.deepEqual(parseAssetSnapshotRow({
  id: 'snapshot-1',
  snapshot_date: '2026-08-27',
  total_value: '10000.5',
  total_unrealized_pnl: '350.25',
  stock_value: '8000.5',
  cash_value: '2000',
  source: 'Fugle 行情＋投資組合計算',
  created_at: '2026-08-27T01:00:00.000Z',
}), {
  id: 'snapshot-1',
  snapshotDate: '2026-08-27',
  baseCurrency: 'TWD',
  usdToTwd: null,
  exchangeRateDate: null,
  exchangeRateSource: null,
  totalValue: 10000.5,
  unrealizedPnl: 350.25,
  stockValue: 8000.5,
  cashValue: 2000,
  source: 'Fugle 行情＋投資組合計算',
  createdAt: '2026-08-27T01:00:00.000Z',
  details: null,
})

const snapshotWithRate = parseAssetSnapshotRow({
  id: 'snapshot-2',
  snapshot_date: '2026-09-03',
  base_currency: 'TWD',
  usd_to_twd: '31.757562',
  exchange_rate_date: '2026-09-03',
  exchange_rate_source: 'Frankfurter（ECB）',
  total_value: 10000,
  total_unrealized_pnl: null,
  stock_value: 7000,
  cash_value: 3000,
  source: '每日批次',
  created_at: '2026-09-03T01:00:00.000Z',
})
assert.equal(snapshotWithRate.usdToTwd, 31.757562)
assert.equal(snapshotWithRate.exchangeRateSource, 'Frankfurter（ECB）')

const goal = normalizeGoalDraft({
  name: '  自住房準備金  ',
  targetAmount: 5_000_000,
  currentAmount: 1_730_000,
  targetDate: '2032-06-30',
})
assert.equal(goal.name, '自住房準備金')
assert.ok(Math.abs(calculateGoalProgress(goal) - 0.346) < 1e-12)
assert.equal(calculateGoalRemaining(goal), 3_270_000)
assert.equal(
  calculateGoalProgress({ ...goal, currentAmount: 6_000_000 }),
  1,
)
assert.throws(
  () => normalizeGoalDraft({ ...goal, targetDate: '2032-02-30' }),
  /有效的目標日期/,
)

const watchDraft = normalizeWatchConditionDraft({
  market: 'TW',
  symbol: ' 2330 ',
  targetType: 'holding',
  conditionType: 'price_below',
  threshold: 1_000,
})
assert.equal(watchDraft.symbol, '2330')
assert.deepEqual(toWatchConditionInsertFields(watchDraft, 'user-1'), {
  user_id: 'user-1',
  market: 'TW',
  symbol: '2330',
  target_type: 'holding',
  condition_type: 'price_below',
  threshold: 1_000,
  definition: {
    version: 1,
    rules: [{ type: 'price', comparator: 'below', threshold: 1_000 }],
    triggerMode: 'crossing',
    frequency: 'periodic',
  },
  trigger_mode: 'crossing',
  frequency: 'periodic',
})

let watchState: WatchConditionState = {
  ...watchDraft,
  enabled: true,
  evaluationState: 'normal',
  lifecycleState: 'active',
  lastValue: null,
  lastDataDate: null,
  triggeredAt: null,
  endedAt: null,
  viewedAt: null,
}

let watchEvaluation = evaluateWatchCondition(watchState, {
  value: 1_005,
  dataDate: '2026-08-20',
  evaluatedAt: '2026-08-20T08:00:00.000Z',
})
assert.equal(watchEvaluation.event, 'none')
watchState = watchEvaluation.next

watchEvaluation = evaluateWatchCondition(watchState, {
  value: 995,
  dataDate: '2026-08-21',
  evaluatedAt: '2026-08-21T08:00:00.000Z',
})
assert.equal(watchEvaluation.event, 'triggered')
assert.equal(watchEvaluation.next.evaluationState, 'attention')
assert.equal(watchEvaluation.next.viewedAt, null)
watchState = { ...watchEvaluation.next, viewedAt: '2026-08-21T09:00:00.000Z' }

watchEvaluation = evaluateWatchCondition(watchState, {
  value: 980,
  dataDate: '2026-08-22',
  evaluatedAt: '2026-08-22T08:00:00.000Z',
})
assert.equal(watchEvaluation.event, 'none')
assert.equal(watchEvaluation.next.viewedAt, '2026-08-21T09:00:00.000Z')
watchState = watchEvaluation.next

watchEvaluation = evaluateWatchCondition(watchState, {
  value: 1_010,
  dataDate: '2026-08-23',
  evaluatedAt: '2026-08-23T08:00:00.000Z',
})
assert.equal(watchEvaluation.event, 'ended')
assert.equal(watchEvaluation.next.lifecycleState, 'ended')
watchState = watchEvaluation.next

watchEvaluation = evaluateWatchCondition(watchState, {
  value: 990,
  dataDate: '2026-08-24',
  evaluatedAt: '2026-08-24T08:00:00.000Z',
})
assert.equal(watchEvaluation.event, 'triggered')
assert.equal(watchEvaluation.next.viewedAt, null)

const duplicateEvaluation = evaluateWatchCondition(watchEvaluation.next, {
  value: 970,
  dataDate: '2026-08-24',
  evaluatedAt: '2026-08-24T09:00:00.000Z',
})
assert.equal(duplicateEvaluation.event, 'none')
assert.equal(duplicateEvaluation.next.lastValue, 990)

const aboveEvaluation = evaluateWatchCondition(
  {
    ...normalizeWatchConditionDraft({
      market: 'US',
      symbol: 'VOO',
      targetType: 'watching',
      conditionType: 'price_above',
      threshold: 500,
    }),
    enabled: true,
    evaluationState: 'normal',
    lifecycleState: 'active',
    lastValue: 499,
    lastDataDate: '2026-08-20',
    triggeredAt: null,
    endedAt: null,
    viewedAt: null,
  },
  {
    value: 501,
    dataDate: '2026-08-21',
    evaluatedAt: '2026-08-21T08:00:00.000Z',
  },
)
assert.equal(aboveEvaluation.event, 'triggered')

console.log('portfolio check passed')
