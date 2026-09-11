import assert from 'node:assert/strict'
import { calculateRealizedPnl, emptyPortfolio, type TransactionRecord } from '../app/utils/portfolio.ts'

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

assert.equal(calculateRealizedPnl(initial, transactions.filter((transaction) => transaction.side === 'buy')).entries.length, 0)

console.log('realized pnl checks: ok')
