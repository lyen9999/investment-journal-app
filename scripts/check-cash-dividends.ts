import assert from 'node:assert/strict'
import { applyCashDividend, assertTradeAtOrAfterBaseline, emptyPortfolio, replayTrades } from '../app/utils/portfolio.ts'

const dividend = {
  id: 'dividend-1',
  market: 'TW',
  symbol: '2330',
  amount: 100,
  currency: 'TWD',
  occurredAt: '2026-01-01T09:00:00.000Z',
  createdAt: '2026-01-01T09:01:00.000Z',
  status: 'active',
}

const afterDividend = replayTrades(emptyPortfolio(), [], [dividend] as any)
assert.equal(afterDividend.cash.TWD, 100)

const fundedByDividend = replayTrades(emptyPortfolio(), [{
  id: 'trade-1',
  side: 'buy',
  market: 'TW',
  symbol: '2330',
  quantity: 1,
  price: 100,
  currency: 'TWD',
  occurredAt: '2026-01-02T09:00:00.000Z',
  createdAt: '2026-01-02T09:01:00.000Z',
  status: 'active',
}], [dividend] as any)
assert.equal(fundedByDividend.cash.TWD, 0)
assert.equal(fundedByDividend.holdings[0]?.quantity, 1)

const withoutHolding = replayTrades(emptyPortfolio(), [], [dividend] as any)
assert.equal(withoutHolding.cash.TWD, 100)

assert.throws(() => assertTradeAtOrAfterBaseline(dividend.occurredAt, '2026-01-02'), /交易日期早於投資組合起算時間/)
const beforeBaseline = replayTrades(emptyPortfolio(), [], [dividend] as any, '2026-01-02')
assert.equal(beforeBaseline.cash.TWD, 0)

assert.throws(() => applyCashDividend(emptyPortfolio(), {
  market: 'TW', symbol: '2330', amount: -1, currency: 'TWD',
}), /現金股利金額/)

assert.throws(() => applyCashDividend(emptyPortfolio(), {
  market: 'TW', symbol: '2330', amount: 1, currency: 'USD',
}), /市場與股利幣別/)

const voidedDividend = replayTrades(emptyPortfolio(), [], [{
  ...dividend,
  id: 'dividend-voided',
  status: 'voided',
}] as any)
assert.equal(voidedDividend.cash.TWD, 0)

console.log('cash dividend checks: ok')
