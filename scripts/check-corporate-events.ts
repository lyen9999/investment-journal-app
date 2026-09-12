import assert from 'node:assert/strict'
import {
  applyCorporateEvent,
  assertCorporateEventAtOrAfterBaseline,
  calculateRealizedPnl,
  emptyPortfolio,
  replayTrades,
  type CorporateEvent,
  type TransactionRecord,
} from '../app/utils/portfolio.ts'

const transactions: TransactionRecord[] = [{
  id: 'buy-1',
  side: 'buy',
  market: 'TW',
  symbol: '2330',
  quantity: 10,
  price: 100,
  currency: 'TWD',
  occurredAt: '2026-01-02T01:00:00.000Z',
  createdAt: '2026-01-02T01:00:00.000Z',
  status: 'active',
}]

const events: CorporateEvent[] = [
  {
    id: 'stock-dividend-1',
    eventType: 'stock_dividend',
    market: 'TW',
    symbol: '2330',
    shareRatio: 0.1,
    cashAmount: 0,
    currency: 'TWD',
    effectiveAt: '2026-01-03T01:00:00.000Z',
    createdAt: '2026-01-03T01:00:00.000Z',
    status: 'active',
  },
  {
    id: 'split-1',
    eventType: 'split',
    market: 'TW',
    symbol: '2330',
    shareRatio: 2,
    cashAmount: 0,
    currency: 'TWD',
    effectiveAt: '2026-01-04T01:00:00.000Z',
    createdAt: '2026-01-04T01:00:00.000Z',
    status: 'active',
  },
]

const replayed = replayTrades(
  emptyPortfolio({ TWD: 10_000 }),
  [...transactions, {
    ...transactions[0],
    id: 'sell-1',
    side: 'sell' as const,
    quantity: 2,
    price: 60,
    occurredAt: '2026-01-05T01:00:00.000Z',
  }],
  [],
  '2026-01-01',
  events,
)

assert.equal(replayed.holdings[0]?.quantity, 20)
assert.ok(Math.abs((replayed.holdings[0]?.averageCost ?? 0) - (500 / 11)) < 1e-9)
assert.equal(replayed.cash.TWD, 9_120)

const report = calculateRealizedPnl(
  emptyPortfolio({ TWD: 10_000 }),
  [...transactions, {
    ...transactions[0],
    id: 'sell-1',
    side: 'sell' as const,
    quantity: 2,
    price: 60,
    occurredAt: '2026-01-05T01:00:00.000Z',
  }],
  '2026-01-01',
  events,
)
assert.ok(Math.abs((report.entries[0]?.costBasis ?? 0) - (1_000 / 11)) < 1e-9)
assert.ok(Math.abs((report.entries[0]?.realizedPnl ?? 0) - (320 / 11)) < 1e-9)

const exRightExDividend: CorporateEvent = {
  id: 'ex-right-ex-dividend-1',
  eventType: 'ex_right_ex_dividend',
  market: 'TW',
  symbol: '2330',
  shareRatio: 0.1,
  cashAmount: 25,
  currency: 'TWD',
  effectiveAt: '2026-01-03T01:00:00.000Z',
  createdAt: '2026-01-03T01:00:00.000Z',
  status: 'active',
}
const exRightState = replayTrades(
  emptyPortfolio({ TWD: 1_000 }),
  [{ ...transactions[0], price: 50 }],
  [],
  '2026-01-01',
  [exRightExDividend],
)
assert.equal(exRightState.holdings[0]?.quantity, 11)
assert.equal(exRightState.cash.TWD, 525)

const reverseSplitState = applyCorporateEvent(
  { holdings: [{ market: 'TW', symbol: '2330', quantity: 10, averageCost: 100, currency: 'TWD' }], cash: { TWD: 0, USD: 0 } },
  {
    eventType: 'reverse_split', market: 'TW', symbol: '2330', shareRatio: 0.5, cashAmount: 0, currency: 'TWD',
  },
)
assert.equal(reverseSplitState.holdings[0]?.quantity, 5)
assert.equal(reverseSplitState.holdings[0]?.averageCost, 200)

assert.equal(replayTrades(
  emptyPortfolio({ TWD: 1_000 }),
  [{ ...transactions[0], price: 50 }],
  [],
  '2026-01-01',
  [{ ...events[1], id: 'pre-baseline-event', effectiveAt: '2025-12-31T01:00:00.000Z' }],
).holdings[0]?.quantity, 10)
assert.throws(() => assertCorporateEventAtOrAfterBaseline('2025-12-31T01:00:00.000Z', '2026-01-01'), /企業事件生效日早於/)

assert.throws(() => applyCorporateEvent(emptyPortfolio(), {
  eventType: 'split', market: 'TW', symbol: '2330', shareRatio: 1, cashAmount: 0, currency: 'TWD',
}), /拆股比例必須大於 1/)

console.log('corporate event checks: ok')
