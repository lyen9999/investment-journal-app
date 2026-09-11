import assert from 'node:assert/strict'
import { assertTradeAtOrAfterBaseline, calculateRealizedPnl, emptyPortfolio, replayTrades, validateInitialDate, type TransactionRecord } from '../app/utils/portfolio.ts'

const initial = emptyPortfolio({ TWD: 10_000, USD: 1_000 })
const transactions: TransactionRecord[] = [
  {
    id: 'tw-buy-1', side: 'buy', market: 'TW', symbol: '2330', quantity: 10, price: 100,
    fee: 10, tax: 0, currency: 'TWD', occurredAt: '2026-01-01T01:00:00.000Z', createdAt: '2026-01-01T01:00:00.000Z', status: 'active',
  },
  {
    id: 'tw-buy-2', side: 'buy', market: 'TW', symbol: '2330', quantity: 10, price: 120,
    fee: 20, tax: 0, currency: 'TWD', occurredAt: '2026-01-02T01:00:00.000Z', createdAt: '2026-01-02T01:00:00.000Z', status: 'active',
  },
  {
    id: 'tw-sell-1', side: 'sell', market: 'TW', symbol: '2330', quantity: 5, price: 150,
    fee: 5, tax: 10, currency: 'TWD', occurredAt: '2026-01-03T01:00:00.000Z', createdAt: '2026-01-03T01:00:00.000Z', status: 'active',
  },
  {
    id: 'us-buy', side: 'buy', market: 'US', symbol: 'VOO', quantity: 2, price: 100,
    fee: 0, tax: 0, currency: 'USD', occurredAt: '2026-01-01T02:00:00.000Z', createdAt: '2026-01-01T02:00:00.000Z', status: 'active',
  },
  {
    id: 'us-sell', side: 'sell', market: 'US', symbol: 'VOO', quantity: 1, price: 80,
    fee: 1, tax: 0, currency: 'USD', occurredAt: '2026-01-02T02:00:00.000Z', createdAt: '2026-01-02T02:00:00.000Z', status: 'active',
  },
  {
    id: 'ignored-sell', side: 'sell', market: 'TW', symbol: '2330', quantity: 1, price: 999,
    fee: 0, tax: 0, currency: 'TWD', occurredAt: '2026-01-04T01:00:00.000Z', createdAt: '2026-01-04T01:00:00.000Z', status: 'voided',
  },
]

const report = calculateRealizedPnl(initial, transactions)
assert.equal(report.entries.length, 2)
assert.deepEqual(report.entries.map((entry) => entry.id), ['tw-sell-1', 'us-sell'])
assert.equal(report.entries[0]?.grossProceeds, 750)
assert.equal(report.entries[0]?.netProceeds, 735)
assert.equal(report.entries[0]?.costBasis, 557.5)
assert.equal(report.entries[0]?.realizedPnl, 177.5)
assert.ok(Math.abs((report.entries[0]?.realizedPnlPercent ?? 0) - 31.83856502242152) < 1e-12)
assert.equal(report.totals.TWD.realizedPnl, 177.5)
assert.equal(report.totals.TWD.costBasis, 557.5)
assert.equal(report.totals.USD.realizedPnl, -21)
assert.equal(report.totals.USD.costBasis, 100)
assert.equal(report.totals.USD.realizedPnlPercent, -21)

const baselineReport = calculateRealizedPnl({
  holdings: [{ market: 'TW', symbol: '2330', quantity: 10, averageCost: 100, currency: 'TWD' }],
  cash: { TWD: 0, USD: 0 },
}, [
  {
    id: 'before-baseline', side: 'sell', market: 'TW', symbol: '2330', quantity: 1, price: 80,
    currency: 'TWD', occurredAt: '2025-12-31T01:00:00.000Z', createdAt: '2025-12-31T01:00:00.000Z', status: 'active',
  },
  {
    id: 'after-baseline', side: 'sell', market: 'TW', symbol: '2330', quantity: 1, price: 130,
    currency: 'TWD', occurredAt: '2026-01-03T01:00:00.000Z', createdAt: '2026-01-03T01:00:00.000Z', status: 'active',
  },
], '2026-01-01T00:00:00.000Z')
assert.deepEqual(baselineReport.entries.map((entry) => entry.id), ['after-baseline'])
assert.equal(baselineReport.totals.TWD.realizedPnl, 30)

const baselineReplay = replayTrades(emptyPortfolio({ TWD: 1_000 }), [
  {
    id: 'replay-before-baseline', side: 'buy', market: 'TW', symbol: '2330', quantity: 2, price: 100,
    currency: 'TWD', occurredAt: '2025-12-31T01:00:00.000Z', createdAt: '2025-12-31T01:00:00.000Z', status: 'active',
  },
  {
    id: 'replay-at-baseline', side: 'buy', market: 'TW', symbol: '2330', quantity: 1, price: 300,
    currency: 'TWD', occurredAt: '2026-01-01T00:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z', status: 'active',
  },
], [], '2026-01-01T00:00:00.000Z')
assert.equal(baselineReplay.cash.TWD, 700)
assert.deepEqual(baselineReplay.holdings, [{ market: 'TW', symbol: '2330', quantity: 1, averageCost: 300, currency: 'TWD' }])

const dateOnlyReplay = replayTrades(emptyPortfolio({ TWD: 1_000 }), [
  {
    id: 'date-only-before', side: 'buy', market: 'TW', symbol: '2330', quantity: 1, price: 100,
    currency: 'TWD', occurredAt: '2025-12-31T15:59:00.000Z', createdAt: '2025-12-31T15:59:00.000Z', status: 'active',
  },
  {
    id: 'date-only-at', side: 'buy', market: 'TW', symbol: '2330', quantity: 1, price: 300,
    currency: 'TWD', occurredAt: '2025-12-31T16:00:00.000Z', createdAt: '2025-12-31T16:00:00.000Z', status: 'active',
  },
], [], '2026-01-01')
assert.equal(dateOnlyReplay.cash.TWD, 700)
assert.equal(dateOnlyReplay.holdings[0]?.averageCost, 300)
assert.equal(validateInitialDate('2026-01-01', new Date('2026-01-02T00:00:00.000Z')), '2026-01-01')
assert.throws(() => validateInitialDate('2026-01-03', new Date('2026-01-02T00:00:00.000Z')), /起算日期不能晚於今天/)
assert.throws(
  () => assertTradeAtOrAfterBaseline('2025-12-31T01:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  /交易日期早於投資組合起算時間，請改用觀察筆記/,
)
assert.doesNotThrow(() => assertTradeAtOrAfterBaseline('2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'))

assert.equal(calculateRealizedPnl(initial, transactions.filter((transaction) => transaction.side === 'buy')).entries.length, 0)

console.log('realized pnl checks: ok')
