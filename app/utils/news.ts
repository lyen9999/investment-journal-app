import { holdingKey, type PortfolioState } from './portfolio.ts'

/** Extra search/match terms for holdings whose ticker alone is a weak news search term. */
export const NEWS_TERMS_BY_HOLDING: Record<string, string[]> = {
  'TW:0050': ['0050', '元大台灣50', '台灣50'],
  'TW:2330': ['2330', '台積電', 'TSMC'],
  'US:VOO': ['VOO', 'Vanguard S&P 500', 'S&P 500'],
}

export interface RawNewsArticle {
  source: string
  title: string
  description: string
  url: string
  publishedAt: string
}

export interface ProcessedNewsArticle extends RawNewsArticle {
  /** Human-readable labels of the holdings this article actually mentions, e.g. ['台積電 (2330)']. */
  matchedHoldingLabels: string[]
  /** Number of raw articles merged into this one (same title, or judged to be the same event). */
  relatedCount: number
  /** Distinct source names among the merged articles. */
  relatedSources: string[]
}

export interface HoldingNewsTerms {
  key: string
  label: string
  terms: string[]
}

function quoteNewsTerm(value: string): string {
  const safeValue = value.replace(/["\\]/g, ' ').trim().slice(0, 40)
  return safeValue ? `"${safeValue}"` : ''
}

/**
 * Builds one term group per distinct holding, deduped by market+symbol, capped to the first 8 holdings.
 * `holdingNames` is the app's display-name map (e.g. { 'TW:2330': '台積電' }) so the "與哪個持股相關"
 * badge matches the name shown everywhere else, instead of inventing a second label for the same holding.
 */
export function newsHoldingTermGroups(state: PortfolioState, holdingNames: Record<string, string> = {}): HoldingNewsTerms[] {
  return [...new Map(
    state.holdings.slice(0, 8).map((holding) => {
      const key = holdingKey(holding.market, holding.symbol)
      const terms = NEWS_TERMS_BY_HOLDING[key] ?? [holding.symbol]
      const name = holdingNames[key]
      const label = !name || name === holding.symbol ? holding.symbol : `${name} (${holding.symbol})`
      return [key, { key, label, terms }] as const
    }),
  ).values()]
}

export function newsQueryForPortfolio(state: PortfolioState): string {
  const groups = newsHoldingTermGroups(state)
    .map((group) => group.terms.map(quoteNewsTerm).filter(Boolean))
    .filter((terms) => terms.length > 0)
    .map((terms) => `(${terms.join(' OR ')})`)

  return groups.length > 0 ? groups.join(' OR ') : '"台股" OR "美股" OR "ETF"'
}

function normalizeForMatch(value: string): string {
  return value.toLowerCase().normalize('NFKC')
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Returns the holding term groups whose terms genuinely appear in the article's title/description. */
export function matchHoldingsForArticle(
  article: Pick<RawNewsArticle, 'title' | 'description'>,
  holdings: HoldingNewsTerms[],
): HoldingNewsTerms[] {
  const haystack = normalizeForMatch(`${article.title} ${article.description}`)
  return holdings.filter((holding) =>
    holding.terms.some((term) => {
      const needle = normalizeForMatch(term.trim())
      if (!needle) return false
      // Alphanumeric terms (tickers, "TSMC") need a word boundary or "2330" would match inside "12330".
      // CJK terms have no reliable regex word boundary, so a plain substring check is used instead.
      if (/^[a-z0-9]+$/.test(needle)) {
        return new RegExp(`\\b${escapeRegExp(needle)}\\b`, 'i').test(haystack)
      }
      return haystack.includes(needle)
    }),
  )
}

/** Strips punctuation/whitespace so trivially-different renderings of the same headline compare equal. */
export function normalizeTitleForDedupe(title: string): string {
  return normalizeForMatch(title).replace(/[\s\p{P}\p{S}]+/gu, '')
}

// Character bigrams rather than whitespace-split words: CJK headlines carry no spaces between words,
// so splitting on punctuation alone would treat each entire clause as one token and never match across
// outlets that phrase the same event differently.
function titleBigrams(title: string): Set<string> {
  const normalized = normalizeForMatch(title).replace(/[^\p{L}\p{N}]+/gu, '')
  if (normalized.length < 2) return new Set(normalized ? [normalized] : [])

  const bigrams = new Set<string>()
  for (let i = 0; i < normalized.length - 1; i++) {
    bigrams.add(normalized.slice(i, i + 2))
  }
  return bigrams
}

/** Bigram-overlap ratio (0-1) used as a cheap "are these two headlines about the same event?" heuristic. */
function titleSimilarity(a: string, b: string): number {
  const bigramsA = titleBigrams(a)
  const bigramsB = titleBigrams(b)
  if (bigramsA.size === 0 || bigramsB.size === 0) return 0

  let overlap = 0
  for (const bigram of bigramsA) {
    if (bigramsB.has(bigram)) overlap += 1
  }
  return overlap / Math.min(bigramsA.size, bigramsB.size)
}

const SAME_EVENT_SIMILARITY_THRESHOLD = 0.6

/**
 * Collapses exact-title duplicates and near-duplicate headlines (different outlets covering the
 * same event) into single entries, keeping the earliest-seen article as the representative one.
 */
export function dedupeAndGroupArticles<T extends RawNewsArticle>(articles: T[]): { article: T; relatedCount: number; relatedSources: string[] }[] {
  const groups: { primary: T; merged: T[]; normalizedTitle: string }[] = []

  for (const article of articles) {
    const normalizedTitle = normalizeTitleForDedupe(article.title)
    if (!normalizedTitle) continue

    const existing = groups.find(
      (group) => group.normalizedTitle === normalizedTitle || titleSimilarity(group.primary.title, article.title) >= SAME_EVENT_SIMILARITY_THRESHOLD,
    )
    if (existing) {
      existing.merged.push(article)
      continue
    }

    groups.push({ primary: article, merged: [article], normalizedTitle })
  }

  return groups.map((group) => ({
    article: group.primary,
    relatedCount: group.merged.length,
    relatedSources: [...new Set(group.merged.map((item) => item.source).filter(Boolean))],
  }))
}

/**
 * Full pipeline for the news module: keep only articles that truly mention a held position (skipped
 * when the portfolio is empty, since the fallback query is generic market news, not holding-specific),
 * tag each survivor with the holdings it matched, then merge duplicates/same-event coverage.
 */
export function processNewsArticles<T extends RawNewsArticle>(
  articles: T[],
  state: PortfolioState,
  holdingNames: Record<string, string> = {},
): ProcessedNewsArticle[] {
  const holdingTerms = newsHoldingTermGroups(state, holdingNames)

  const relevant = holdingTerms.length === 0
    ? articles.map((article) => ({ article, matchedHoldingLabels: [] as string[] }))
    : articles
        .map((article) => ({ article, matched: matchHoldingsForArticle(article, holdingTerms) }))
        .filter((entry) => entry.matched.length > 0)
        .map((entry) => ({ article: entry.article, matchedHoldingLabels: entry.matched.map((holding) => holding.label) }))

  const matchedHoldingLabelsByUrl = new Map(relevant.map((entry) => [entry.article.url, entry.matchedHoldingLabels]))

  return dedupeAndGroupArticles(relevant.map((entry) => entry.article)).map(({ article, relatedCount, relatedSources }) => ({
    ...article,
    matchedHoldingLabels: matchedHoldingLabelsByUrl.get(article.url) ?? [],
    relatedCount,
    relatedSources,
  }))
}
