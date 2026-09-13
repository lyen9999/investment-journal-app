import assert from 'node:assert/strict'
import { calculateInvestmentReturn, calculateXirr, emptyPortfolio, type CorporateEvent, type CashDividend, type TransactionRecord } from '../app/utils/portfolio.ts'

// Simple two-flow case: invest 1000, get back 1100 exactly one year later => 10%.
const simple = calculateXirr([
  { date: '2025-01-01T00:00:00.000Z', amount: -1000 },
  { date: '2026-01-01T00:00:00.000Z', amount: 1100 },
])
assert.ok(simple !== null)
assert.ok(Math.abs((simple ?? 0) - 0.1) < 1e-4, `expected ~0.1, got ${simple}`)

// Doubling in ~2 years (2024 is a leap year, so this spans 731 days, not
// exactly 730) is ~41.4% annualized.
const doubling = calculateXirr([
  { date: '2024-01-01T00:00:00.000Z', amount: -1000 },
  { date: '2026-01-01T00:00:00.000Z', amount: 2000 },
])
assert.ok(doubling !== null)
assert.ok(Math.abs((doubling ?? 0) - (Math.sqrt(2) - 1)) < 1e-2, `expected ~0.4142, got ${doubling}`)

// Multiple irregular flows: buy, partial sell, dividend, then terminal value.
const irregular = calculateXirr([
  { date: '2024-01-01T00:00:00.000Z', amount: -1000 },
  { date: '2024-07-01T00:00:00.000Z', amount: 50 },
  { date: '2025-01-01T00:00:00.000Z', amount: -500 },
  { date: '2026-01-01T00:00:00.000Z', amount: 1800 },
])
assert.ok(irregular !== null)
// Sanity check: plugging the solved rate back in should net out to ~0.
function npvCheck(rate: number): number {
  const flows = [
    { time: Date.parse('2024-01-01T00:00:00.000Z'), amount: -1000 },
    { time: Date.parse('2024-07-01T00:00:00.000Z'), amount: 50 },
    { time: Date.parse('2025-01-01T00:00:00.000Z'), amount: -500 },
    { time: Date.parse('2026-01-01T00:00:00.000Z'), amount: 1800 },
  ]
  const t0 = flows[0]!.time
  return flows.reduce((sum, flow) => {
    const years = (flow.time - t0) / (365 * 24 * 60 * 60 * 1000)
    return sum + flow.amount / Math.pow(1 + rate, years)
  }, 0)
}
assert.ok(Math.abs(npvCheck(irregular ?? 0)) < 1e-4)

// Fewer than two flows, or flows that never change sign, can't be solved.
assert.equal(calculateXirr([]), null)
assert.equal(calculateXirr([{ date: '2026-01-01', amount: -1000 }]), null)
assert.equal(calculateXirr([
  { date: '2025-01-01', amount: -1000 },
  { date: '2026-01-01', amount: -500 },
]), null)

// --- calculateInvestmentReturn: builds the cash flows from portfolio history ---
const initial = emptyPortfolio({ TWD: 10_000, USD: 1_000 })
const transactions: TransactionRecord[] = [
  {
    id: 'buy-1', side: 'buy', market: 'TW', symbol: '2330', quantity: 10, price: 100,
    fee: 10, tax: 0, currency: 'TWD', occurredAt: '2025-01-01T01:00:00.000Z', createdAt: '2025-01-01T01:00:00.000Z', status: 'active',
  },
  {
    id: 'sell-1', side: 'sell', market: 'TW', symbol: '2330', quantity: 5, price: 150,
    fee: 5, tax: 10, currency: 'TWD', occurredAt: '2025-06-01T01:00:00.000Z', createdAt: '2025-06-01T01:00:00.000Z', status: 'active',
  },
  {
    id: 'ignored', side: 'buy', market: 'TW', symbol: '2330', quantity: 1, price: 999,
    fee: 0, tax: 0, currency: 'TWD', occurredAt: '2025-07-01T01:00:00.000Z', createdAt: '2025-07-01T01:00:00.000Z', status: 'voided',
  },
]
const cashDividends: CashDividend[] = [
  {
    id: 'div-1', market: 'TW', symbol: '2330', amount: 200, currency: 'TWD',
    occurredAt: '2025-08-01T00:00:00.000Z', createdAt: '2025-08-01T00:00:00.000Z', status: 'active',
  },
]
const corporateEvents: CorporateEvent[] = [
  {
    id: 'exdiv-1', eventType: 'ex_right_ex_dividend', market: 'TW', symbol: '2330', shareRatio: 0, cashAmount: 50, currency: 'TWD',
    effectiveAt: '2025-09-01T00:00:00.000Z', createdAt: '2025-09-01T00:00:00.000Z', status: 'active',
  },
]

const report = calculateInvestmentReturn(
  initial,
  transactions,
  cashDividends,
  corporateEvents,
  '2025-01-01T00:00:00.000Z',
  900,
  '2026-01-01T00:00:00.000Z',
  { displayCurrency: 'TWD', usdToTwd: 32 },
)

assert.equal(report.investedCost, 1010) // 10 * 100 + fee 10, voided buy excluded
assert.equal(report.proceeds, 735) // 5 * 150 - fee 5 - tax 10
assert.equal(report.dividendIncome, 250) // 200 dividend + 50 ex-dividend cash
assert.equal(report.currentValue, 900)
assert.equal(report.cashFlows.length, 5) // buy, sell, dividend, ex-div cash, terminal value
assert.ok(report.xirr !== null)

// A sell whose fixed fee+tax exceed its gross proceeds nets negative — the
// accumulation must preserve that sign rather than silently treating it as a
// positive amount recovered (the display layer is responsible for showing
// the sign, not for the accumulation to hide it).
const lossyReport = calculateInvestmentReturn(
  emptyPortfolio(),
  [
    { id: 'buy-lossy', side: 'buy', market: 'TW', symbol: '0050', quantity: 1, price: 0.05, fee: 0, tax: 0, currency: 'TWD', occurredAt: '2025-01-01T00:00:00.000Z', createdAt: '2025-01-01T00:00:00.000Z', status: 'active' },
    { id: 'sell-lossy', side: 'sell', market: 'TW', symbol: '0050', quantity: 1, price: 0.01, fee: 5, tax: 5, currency: 'TWD', occurredAt: '2025-06-01T00:00:00.000Z', createdAt: '2025-06-01T00:00:00.000Z', status: 'active' },
  ],
  [],
  [],
  '2025-01-01T00:00:00.000Z',
  0,
  '2026-01-01T00:00:00.000Z',
  { displayCurrency: 'TWD', usdToTwd: 32 },
)
assert.equal(lossyReport.proceeds, -9.99) // 1 * 0.01 - 5 - 5, kept negative

// Baseline holdings carried into the report's invested cost, converted at the
// given rate — the currency-conversion path this exercises is the same one
// used for historical foreign-currency flows.
const baselinePortfolio = {
  ...emptyPortfolio(),
  holdings: [{ market: 'US' as const, symbol: 'VOO', quantity: 2, averageCost: 100, currency: 'USD' as const }],
}
const baselineReport = calculateInvestmentReturn(
  baselinePortfolio,
  [],
  [],
  [],
  '2025-01-01T00:00:00.000Z',
  7_000,
  '2026-01-01T00:00:00.000Z',
  { displayCurrency: 'TWD', usdToTwd: 32 },
)
assert.equal(baselineReport.investedCost, 6_400) // 2 * 100 USD * 32
assert.equal(baselineReport.cashFlows.length, 2) // baseline outlay + terminal value

// No baseline holdings and nothing invested at all resolves to no flows / no solvable rate.
const emptyReport = calculateInvestmentReturn(
  emptyPortfolio(),
  [],
  [],
  [],
  '2025-01-01T00:00:00.000Z',
  0,
  '2026-01-01T00:00:00.000Z',
  { displayCurrency: 'TWD', usdToTwd: 32 },
)
assert.equal(emptyReport.cashFlows.length, 0)
assert.equal(emptyReport.xirr, null)

console.log('xirr checks: ok')
