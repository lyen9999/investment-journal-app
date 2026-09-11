import assert from 'node:assert/strict'
import { applyTrade, emptyPortfolio } from '../app/utils/portfolio.ts'

const afterBuy = applyTrade(emptyPortfolio({ TWD: 1_000 }), {
  side: 'buy',
  market: 'TW',
  symbol: '2330',
  quantity: 1,
  price: 100,
  currency: 'TWD',
  fee: 10,
  tax: 5,
})
assert.equal(afterBuy.cash.TWD, 885)
assert.equal(afterBuy.holdings[0]?.averageCost, 115)

const afterSell = applyTrade({
  holdings: [{ market: 'TW', symbol: '2330', quantity: 10, averageCost: 100, currency: 'TWD' }],
  cash: { TWD: 0, USD: 0 },
}, {
  side: 'sell',
  market: 'TW',
  symbol: '2330',
  quantity: 1,
  price: 100,
  currency: 'TWD',
  fee: 10,
  tax: 5,
})
assert.equal(afterSell.cash.TWD, 85)
assert.equal(afterSell.holdings[0]?.quantity, 9)
assert.equal(afterSell.holdings[0]?.averageCost, 100)

assert.equal(applyTrade(emptyPortfolio({ TWD: 1_000 }), {
  side: 'buy', market: 'TW', symbol: '2330', quantity: 1, price: 100, currency: 'TWD',
}).cash.TWD, 900)

assert.throws(() => applyTrade(emptyPortfolio({ TWD: 1_000 }), {
  side: 'buy', market: 'TW', symbol: '2330', quantity: 1, price: 100, currency: 'TWD', fee: -1, tax: 0,
}), /手續費/)

assert.throws(() => applyTrade(emptyPortfolio({ TWD: 1_000 }), {
  side: 'buy', market: 'TW', symbol: '2330', quantity: 1, price: 100, currency: 'TWD', fee: 0, tax: -1,
}), /交易稅/)

console.log('trade cost checks: ok')
