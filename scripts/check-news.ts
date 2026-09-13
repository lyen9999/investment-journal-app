import assert from 'node:assert/strict'
import {
  dedupeAndGroupArticles,
  matchHoldingsForArticle,
  newsFetchErrorMessage,
  newsHoldingTermGroups,
  newsQueryForPortfolio,
  processNewsArticles,
  type RawNewsArticle,
} from '../app/utils/news.ts'
import type { PortfolioState } from '../app/utils/portfolio.ts'

function article(overrides: Partial<RawNewsArticle>): RawNewsArticle {
  return {
    source: '來源',
    title: '標題',
    description: '',
    url: 'https://example.com/1',
    publishedAt: '2026-09-13T00:00:00.000Z',
    ...overrides,
  }
}

const portfolio: PortfolioState = {
  holdings: [
    { market: 'TW', symbol: '2330', quantity: 1000, averageCost: 500, currency: 'TWD' },
    { market: 'US', symbol: 'VOO', quantity: 10, averageCost: 400, currency: 'USD' },
  ],
  cash: { TWD: 0, USD: 0 },
}

const holdingNames = { 'TW:2330': '台積電', 'US:VOO': '美股 ETF' }

// -- relevance: only articles that genuinely mention a holding survive --
const groups = newsHoldingTermGroups(portfolio, holdingNames)
assert.equal(groups.length, 2)
assert.deepEqual(groups.find((g) => g.key === 'TW:2330')?.label, '台積電 (2330)')

const relevant = article({ url: 'https://example.com/2330', title: '台積電法說會釋出樂觀展望' })
const unrelated = article({ url: 'https://example.com/other', title: '央行升息半碼影響房市' })
assert.equal(matchHoldingsForArticle(relevant, groups).length, 1)
assert.equal(matchHoldingsForArticle(unrelated, groups).length, 0)

// A loose NewsAPI match ("233" inside a longer number) must not count as a "2330" hit.
const falsePositive = article({ title: '某公司股價來到 12330 元創新高' })
assert.equal(matchHoldingsForArticle(falsePositive, groups).length, 0)

// -- exact-title dedupe --
const exactDupes = [
  article({ url: 'https://a.com/1', source: 'A報', title: '台積電法說會釋出樂觀展望' }),
  article({ url: 'https://b.com/1', source: 'B報', title: '台積電法說會釋出樂觀展望' }),
]
const deduped = dedupeAndGroupArticles(exactDupes)
assert.equal(deduped.length, 1)
assert.equal(deduped[0]!.relatedCount, 2)
assert.deepEqual(deduped[0]!.relatedSources.sort(), ['A報', 'B報'])

// -- same-event merge across differently-worded headlines --
const sameEvent = [
  article({ url: 'https://a.com/2', source: 'A報', title: '台積電第三季法說會：展望樂觀，AI 需求強勁' }),
  article({ url: 'https://b.com/2', source: 'B報', title: '台積電法說會展望樂觀 AI 需求強勁帶動股價' }),
]
assert.equal(dedupeAndGroupArticles(sameEvent).length, 1)

// -- distinct stories about the same holding stay separate --
const distinctStories = [
  article({ url: 'https://a.com/3', title: '台積電法說會釋出樂觀展望' }),
  article({ url: 'https://b.com/3', title: '台積電宣布上調資本支出計畫' }),
]
assert.equal(dedupeAndGroupArticles(distinctStories).length, 2)

// -- full pipeline: filters, tags with matched holdings, and dedupes together --
const feed: RawNewsArticle[] = [
  article({ url: 'https://a.com/4', source: 'A報', title: '台積電法說會釋出樂觀展望' }),
  article({ url: 'https://b.com/4', source: 'B報', title: '台積電法說會釋出樂觀展望' }),
  article({ url: 'https://c.com/1', title: 'VOO 追蹤的 S&P 500 指數創新高', description: 'Vanguard S&P 500 ETF' }),
  article({ url: 'https://d.com/1', title: '不相關的新聞：某地舉辦花卉展' }),
]
const processed = processNewsArticles(feed, portfolio, holdingNames)
assert.equal(processed.length, 2, '不相關新聞應被過濾，重複報導應合併')
const tsmc = processed.find((item) => item.url === 'https://a.com/4')
assert.ok(tsmc)
assert.deepEqual(tsmc!.matchedHoldingLabels, ['台積電 (2330)'])
assert.equal(tsmc!.relatedCount, 2)

// -- an empty portfolio falls back to a generic market query and skips relevance filtering --
const emptyPortfolio: PortfolioState = { holdings: [], cash: { TWD: 0, USD: 0 } }
assert.match(newsQueryForPortfolio(emptyPortfolio), /ETF/)
const genericFeed = [article({ url: 'https://d.com/2', title: '不相關的新聞：某地舉辦花卉展' })]
assert.equal(processNewsArticles(genericFeed, emptyPortfolio).length, 1)

// -- watched symbols (not held) still drive the search query and the relevance filter --
const watchedSymbols = [{ market: 'TW' as const, symbol: '0050' }]
assert.equal(newsHoldingTermGroups(emptyPortfolio, {}, watchedSymbols).length, 1)
assert.doesNotMatch(newsQueryForPortfolio(emptyPortfolio, watchedSymbols), /ETF" OR "美股" OR "台股"/, '有留意標的時不應退回泛用查詢')

const watchedFeed: RawNewsArticle[] = [
  article({ url: 'https://e.com/1', title: '0050 成分股調整，追蹤資金大幅流入' }),
  article({ url: 'https://d.com/3', title: '不相關的新聞：某地舉辦花卉展' }),
]
const watchedProcessed = processNewsArticles(watchedFeed, emptyPortfolio, {}, watchedSymbols)
assert.equal(watchedProcessed.length, 1, '未持有但有留意的標的應被視為相關')
assert.deepEqual(watchedProcessed[0]!.matchedHoldingLabels, ['0050'])

// -- a watched symbol that's also held is deduped, not double-counted --
const heldAndWatched = newsHoldingTermGroups(portfolio, holdingNames, [{ market: 'TW', symbol: '2330' }])
assert.equal(heldAndWatched.length, 2, '同一標的同時持有與留意時只應出現一次')

// -- fetch error messages actually differ by cause, instead of one generic message for everything --
assert.match(newsFetchErrorMessage(503), /金鑰/)
assert.match(newsFetchErrorMessage(400), /搜尋條件/)
assert.match(newsFetchErrorMessage(502), /額度|連線/)
assert.match(newsFetchErrorMessage(undefined), /額度|連線/)
assert.notEqual(newsFetchErrorMessage(503), newsFetchErrorMessage(502))

console.log('check:news passed')
