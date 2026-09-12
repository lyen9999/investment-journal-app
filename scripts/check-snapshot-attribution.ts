import assert from 'node:assert/strict'
import {
  buildAssetSnapshotDetails,
  parseAssetSnapshotRow,
  snapshotEventsBetween,
  type AssetSnapshotEventInput,
  type AssetSnapshotValuation,
} from '../app/utils/asset-snapshots.ts'

const previous: AssetSnapshotValuation = {
  holdings: [
    { market: 'TW', symbol: '2330', quantity: 10, price: 100, currency: 'TWD' },
    { market: 'US', symbol: 'VOO', quantity: 2, price: 100, currency: 'USD' },
  ],
  cash: { TWD: 1_000, USD: 50 },
  usdToTwd: 30,
}
const current: AssetSnapshotValuation = {
  holdings: [
    { market: 'TW', symbol: '2330', quantity: 10, price: 110, currency: 'TWD' },
    { market: 'US', symbol: 'VOO', quantity: 2, price: 90, currency: 'USD' },
  ],
  cash: { TWD: 1_000, USD: 50 },
  usdToTwd: 31,
}

const marketChange = buildAssetSnapshotDetails(current, previous, [])
assert.equal(marketChange.breakdown.stockPriceChange, -500)
assert.equal(marketChange.breakdown.exchangeRateChange, 230)
assert.equal(marketChange.breakdown.cashChange, 0)
assert.deepEqual(marketChange.breakdown.transactions, [])
assert.deepEqual(marketChange.breakdown.dataNotUpdated, [])

const dividend: AssetSnapshotEventInput = {
  id: 'dividend-1',
  kind: 'cash_dividend',
  market: 'TW',
  symbol: '2330',
  occurredAt: '2026-09-12T02:00:00.000Z',
  currency: 'TWD',
  amount: 50,
}
const cashChange = buildAssetSnapshotDetails({
  holdings: previous.holdings,
  cash: { TWD: 1_050, USD: 50 },
  usdToTwd: 30,
}, previous, [dividend])
assert.equal(cashChange.breakdown.cashChange, 50)
assert.deepEqual(cashChange.breakdown.transactions, [{
  id: 'dividend-1',
  kind: 'cash_dividend',
  market: 'TW',
  symbol: '2330',
  occurredAt: '2026-09-12T02:00:00.000Z',
}])

const buyEvent = {
  id: 'trade-1',
  side: 'buy' as const,
  market: 'TW' as const,
  symbol: '0050',
  quantity: 1,
  price: 100,
  fee: 10,
  tax: 5,
  currency: 'TWD' as const,
  occurredAt: '2026-09-12T03:00:00.000Z',
  createdAt: '2026-09-12T03:01:00.000Z',
  status: 'active' as const,
}
const events = snapshotEventsBetween([buyEvent], [], {
  fromDate: '2026-09-11',
  toDate: '2026-09-12',
})
const tradeChange = buildAssetSnapshotDetails({
  holdings: [...previous.holdings, { market: 'TW', symbol: '0050', quantity: 1, price: 100, currency: 'TWD' }],
  cash: { TWD: 885, USD: 50 },
  usdToTwd: 30,
}, previous, events)
assert.equal(tradeChange.breakdown.cashChange, 0)
assert.equal(tradeChange.breakdown.transactions[0]?.side, 'buy')

const missingRate = buildAssetSnapshotDetails({ ...current, usdToTwd: null }, previous, [])
assert.equal(missingRate.breakdown.exchangeRateChange, null)
assert.ok(missingRate.breakdown.dataNotUpdated.includes('匯率尚未更新'))

const firstSnapshot = buildAssetSnapshotDetails(current, null, [])
assert.equal(firstSnapshot.breakdown.stockPriceChange, null)
assert.equal(firstSnapshot.breakdown.exchangeRateChange, null)
assert.equal(firstSnapshot.breakdown.cashChange, null)
assert.deepEqual(firstSnapshot.breakdown.dataNotUpdated, ['尚無上一筆快照可比較'])

const parsed = parseAssetSnapshotRow({
  id: 'snapshot-1',
  snapshot_date: '2026-09-13',
  base_currency: 'TWD',
  usd_to_twd: 31,
  exchange_rate_date: '2026-09-12',
  exchange_rate_source: 'test',
  total_value: 1_000,
  total_unrealized_pnl: 10,
  stock_value: 900,
  cash_value: 100,
  source: 'test',
  created_at: '2026-09-13T00:00:00.000Z',
  change_breakdown: {
    stock_price_change: -500,
    exchange_rate_change: 230,
    cash_change: 50,
    transactions: [],
    data_not_updated: [],
    valuation: current,
  },
})
assert.equal(parsed.details?.breakdown.stockPriceChange, -500)
assert.equal(parsed.details?.breakdown.exchangeRateChange, 230)
assert.equal(parsed.details?.valuation?.usdToTwd, 31)

console.log('Snapshot attribution checks passed')
