import assert from 'node:assert/strict'
import {
  applyTrade,
  calculatePortfolioSummary,
  calculateUnrealizedPnl,
  emptyPortfolio,
} from '../app/utils/portfolio.ts'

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

console.log('portfolio check passed')
