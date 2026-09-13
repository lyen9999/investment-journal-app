import assert from 'node:assert/strict'
import {
  buildTodayConclusionSourceCatalog,
  normalizeTodayConclusionDetails,
  parseTodayConclusionDetails,
} from '../app/utils/ai-conclusion.ts'

const journalId = '11111111-1111-4111-8111-111111111111'
const context = {
  displayCurrency: 'TWD' as const,
  totalValue: 1_000_000,
  stockAllocation: 0.8,
  cashAllocation: 0.2,
  holdings: [
    {
      market: 'TW',
      symbol: '2330',
      marketValue: 800_000,
      unrealizedPnl: 20_000,
      allocation: 0.8,
    },
  ],
  quoteUpdatedAt: '2026-09-13T08:00:00.000Z',
  journalEntries: [{ id: journalId, entryDate: '2026-09-12', content: '今天先記錄，再看資料。' }],
}

const sources = buildTodayConclusionSourceCatalog(context)
assert.deepEqual(sources.map((source) => source.id), [
  'portfolio',
  'cash',
  'holding:TW:2330',
  `journal:${journalId}`,
])

const details = normalizeTodayConclusionDetails([
  { text: '目前總額維持在台幣一百萬元。', sourceIds: ['portfolio'] },
  { text: '台積電是目前主要持股。', sourceIds: ['holding:TW:2330', `journal:${journalId}`] },
], sources)
assert.equal(details[0]?.sourceRefs[0]?.sourceId, 'portfolio-details')
assert.deepEqual(details[1]?.sourceRefs.map((source) => source.sourceType), ['portfolio', 'journal_note'])
assert.throws(
  () => normalizeTodayConclusionDetails([{ text: '沒有依據的重點。', sourceIds: [] }], sources),
  /可追溯來源/,
)

assert.deepEqual(
  parseTodayConclusionDetails([
    '舊版細節仍可讀取。',
    { text: '新版細節有來源。', sourceRefs: [sources[0]?.ref] },
  ]),
  [
    { text: '舊版細節仍可讀取。', sourceRefs: [] },
    { text: '新版細節有來源。', sourceRefs: [sources[0]?.ref] },
  ],
)

console.log('AI traceability checks: ok')
