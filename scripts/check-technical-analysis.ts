import assert from 'node:assert/strict'
import {
  aggregateTechnicalBars,
  calculateTechnicalIndicators,
  normalizeTechnicalSeries,
  normalizeTechnicalSeriesByDate,
  parseTechnicalSymbol,
  type TechnicalBar,
  type TechnicalSeries,
} from '../app/utils/technical-analysis.ts'

const bars: TechnicalBar[] = [
  { date: '2026-01-05', open: 100, high: 110, low: 95, close: 105, volume: 10 },
  { date: '2026-01-06', open: 105, high: 115, low: 100, close: 110, volume: 20 },
  { date: '2026-01-12', open: 110, high: 120, low: 105, close: 115, volume: 30 },
  { date: '2026-02-02', open: 115, high: 125, low: 112, close: 120, volume: 40 },
]

assert.deepEqual(parseTechnicalSymbol('tw', ' 2330 '), { market: 'TW', symbol: '2330', key: 'TW:2330' })
assert.deepEqual(parseTechnicalSymbol('US', 'voo'), { market: 'US', symbol: 'VOO', key: 'US:VOO' })
assert.equal(parseTechnicalSymbol('TW', '不合法'), null)

assert.deepEqual(aggregateTechnicalBars(bars, 'week'), [
  { date: '2026-01-05', open: 100, high: 115, low: 95, close: 110, volume: 30 },
  { date: '2026-01-12', open: 110, high: 120, low: 105, close: 115, volume: 30 },
  { date: '2026-02-02', open: 115, high: 125, low: 112, close: 120, volume: 40 },
])
assert.deepEqual(aggregateTechnicalBars(bars, 'month'), [
  { date: '2026-01-01', open: 100, high: 120, low: 95, close: 115, volume: 60 },
  { date: '2026-02-01', open: 115, high: 125, low: 112, close: 120, volume: 40 },
])

const risingBars = Array.from({ length: 40 }, (_, index) => {
  const close = index + 1
  return { date: `2026-01-${String(index + 1).padStart(2, '0')}`, open: close, high: close + 1, low: close - 1, close, volume: 100 }
})
const indicators = calculateTechnicalIndicators(risingBars)
assert.equal(indicators.ma20[19], 10.5)
assert.equal(indicators.rsi[14], 100)
assert.ok(indicators.bollinger.upper[19] > indicators.bollinger.middle[19])
assert.ok(indicators.macd.macd[39] !== null)
assert.equal(
  indicators.macd.histogram[39],
  (indicators.macd.macd[39] ?? 0) - (indicators.macd.signal[39] ?? 0),
)

const normalizedSeries = normalizeTechnicalSeries([
    { key: 'TW:2330', symbol: '2330', market: 'TW', values: [50, 55, 45] },
    { key: 'US:VOO', symbol: 'VOO', market: 'US', values: [100, 90, 110] },
  ]).map((item) => ({
    ...item,
    values: item.values.map((value) => value === null ? null : Number(value.toFixed(8))),
  }))
assert.deepEqual(
  normalizedSeries,
  [
    { key: 'TW:2330', symbol: '2330', market: 'TW', values: [100, 110, 90] },
    { key: 'US:VOO', symbol: 'VOO', market: 'US', values: [100, 90, 110] },
  ],
)

const comparisonSeries: TechnicalSeries[] = [
  { key: 'TW:2330', symbol: '2330', market: 'TW', bars: [bars[0]!, bars[1]!, bars[2]!], source: 'test', dataDate: bars[2]!.date },
  { key: 'US:VOO', symbol: 'VOO', market: 'US', bars: [bars[1]!, bars[2]!, bars[3]!], source: 'test', dataDate: bars[3]!.date },
]
const alignedComparison = normalizeTechnicalSeriesByDate(comparisonSeries)
assert.deepEqual(alignedComparison.dates, ['2026-01-06', '2026-01-12'])
assert.deepEqual(
  alignedComparison.series.map((item) => item.values.map((value) => value === null ? null : Number(value.toFixed(8)))),
  [[100, 104.54545455], [100, 104.54545455]],
)

console.log('technical analysis checks: ok')
