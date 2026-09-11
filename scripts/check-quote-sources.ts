import assert from 'node:assert/strict'
import {
  createDefaultQuoteSourcePreferences,
  normalizeQuoteSourceOrder,
  normalizeQuoteSourcePreferences,
  quoteSourceLabel,
} from '../app/utils/quote-sources.ts'

const defaults = createDefaultQuoteSourcePreferences()
assert.deepEqual(defaults.TW, ['fugle', 'finmind', 'yahoo', 'twse'])
assert.deepEqual(defaults.US, ['yahoo', 'alphaVantage', 'fred'])

assert.deepEqual(
  normalizeQuoteSourceOrder('TW', ['twse', 'fugle', 'twse', 'unknown']),
  ['twse', 'fugle', 'finmind', 'yahoo'],
)
assert.deepEqual(
  normalizeQuoteSourceOrder('US', ['fred', 'yahoo']),
  ['fred', 'yahoo', 'alphaVantage'],
)
assert.deepEqual(
  normalizeQuoteSourcePreferences({
    tw_source_order: ['twse'],
    us_source_order: ['fred', 'invalid'],
  }),
  {
    TW: ['twse', 'fugle', 'finmind', 'yahoo'],
    US: ['fred', 'yahoo', 'alphaVantage'],
  },
)
assert.equal(quoteSourceLabel('fugle'), 'Fugle')
assert.equal(quoteSourceLabel('missing'), '未知來源')

console.log('quote source checks: ok')
