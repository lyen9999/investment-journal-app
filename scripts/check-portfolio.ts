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
import { selectQuoteSources } from '../app/utils/market-sources.ts'
import { parseDataDate, parsePrice, hasCompleteQuoteData } from '../server/utils/quotes.ts'
import { createRateLimiter } from '../server/utils/rate-limit.ts'

assert.equal(parseDataDate('2026/08/27'), '2026-08-27')
assert.equal(parseDataDate('1150827'), '2026-08-27')
assert.equal(parsePrice('1,234.50'), 1234.5)
assert.equal(parsePrice('--'), null)
assert.deepEqual(selectQuoteSources({ 'TW:2330': 'Fugle', 'US:VIXCLS': 'FRED' }, ['TW:2330']), { 'TW:2330': 'Fugle' })
assert.equal(hasCompleteQuoteData({ key: 'TW:2330', price: 1_000, dataDate: '2026-08-27', source: 'Fugle' }), true)
assert.equal(hasCompleteQuoteData({ key: 'TW:2330', price: 1_000, dataDate: null, source: 'Fugle' }), false)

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
  totalValue: 10000.5,
  unrealizedPnl: 350.25,
  stockValue: 8000.5,
  cashValue: 2000,
  source: 'Fugle 行情＋投資組合計算',
  createdAt: '2026-08-27T01:00:00.000Z',
})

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
