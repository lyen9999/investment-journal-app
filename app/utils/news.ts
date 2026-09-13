import { holdingKey, type Market, type PortfolioState } from './portfolio.ts'

/** Minimal shape needed from a watch condition to fold it into the news search — avoids a hard
 * dependency on the full WatchCondition type here. */
export interface NewsWatchSymbol {
  market: Market
  symbol: string
}

/**
 * Extra search/match terms for holdings whose ticker alone is a weak news search term (a bare "2317"
 * or "AAPL" rarely appears in a headline the way the company/中文簡稱 does). Starter set covers
 * commonly-held/watched TW large caps + popular ETFs and US large caps + popular ETFs; a symbol not
 * listed here just falls back to searching its raw ticker (see newsHoldingTermGroups), so add more
 * entries as needed rather than treating this as exhaustive.
 */
export const NEWS_TERMS_BY_HOLDING: Record<string, string[]> = {
  // -- TW: 權值股 --
  'TW:2330': ['2330', '台積電', 'TSMC'],
  'TW:2317': ['2317', '鴻海', 'Foxconn', 'Hon Hai'],
  'TW:2454': ['2454', '聯發科', 'MediaTek'],
  'TW:2308': ['2308', '台達電', 'Delta Electronics'],
  'TW:2382': ['2382', '廣達', 'Quanta Computer'],
  'TW:2303': ['2303', '聯電', 'UMC'],
  'TW:3008': ['3008', '大立光', 'Largan'],
  'TW:2412': ['2412', '中華電', 'Chunghwa Telecom'],
  'TW:2603': ['2603', '長榮', 'Evergreen Marine'],
  'TW:1301': ['1301', '台塑', 'Formosa Plastics'],
  'TW:2881': ['2881', '富邦金', 'Fubon Financial'],
  'TW:2882': ['2882', '國泰金', 'Cathay Financial'],
  'TW:2891': ['2891', '中信金', 'CTBC Financial'],
  // -- TW: 熱門 ETF --
  'TW:0050': ['0050', '元大台灣50', '台灣50'],
  'TW:0056': ['0056', '元大高股息'],
  'TW:00878': ['00878', '國泰永續高股息'],
  'TW:00919': ['00919', '群益台灣精選高息'],
  // -- US: 大型股 --
  'US:AAPL': ['AAPL', 'Apple'],
  'US:MSFT': ['MSFT', 'Microsoft'],
  'US:NVDA': ['NVDA', 'Nvidia'],
  'US:GOOGL': ['GOOGL', 'Alphabet', 'Google'],
  'US:AMZN': ['AMZN', 'Amazon'],
  'US:META': ['META', 'Meta Platforms', 'Facebook'],
  'US:TSLA': ['TSLA', 'Tesla'],
  // -- US: 熱門 ETF --
  'US:VOO': ['VOO', 'Vanguard S&P 500', 'S&P 500'],
  'US:SPY': ['SPY', 'S&P 500 ETF'],
  'US:QQQ': ['QQQ', 'Nasdaq 100'],
  'US:VTI': ['VTI', 'Vanguard Total Stock Market'],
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
 * Builds one term group per distinct symbol — current holdings plus anything on the watch list
 * (`watchedSymbols`, e.g. WatchCondition rows the user set up for a stock they don't hold yet) —
 * deduped by market+symbol, capped to the first 8. `holdingNames` is the app's display-name map
 * (e.g. { 'TW:2330': '台積電' }) so the "與哪個持股相關" badge matches the name shown everywhere
 * else, instead of inventing a second label for the same holding.
 */
export function newsHoldingTermGroups(
  state: PortfolioState,
  holdingNames: Record<string, string> = {},
  watchedSymbols: NewsWatchSymbol[] = [],
): HoldingNewsTerms[] {
  return [...new Map(
    [...state.holdings, ...watchedSymbols].map((holding) => {
      const key = holdingKey(holding.market, holding.symbol)
      const terms = NEWS_TERMS_BY_HOLDING[key] ?? [holding.symbol]
      const name = holdingNames[key]
      const label = !name || name === holding.symbol ? holding.symbol : `${name} (${holding.symbol})`
      return [key, { key, label, terms }] as const
    }),
  ).values()].slice(0, 8)
}

export function newsQueryForPortfolio(state: PortfolioState, watchedSymbols: NewsWatchSymbol[] = []): string {
  const groups = newsHoldingTermGroups(state, {}, watchedSymbols)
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
 * Full pipeline for the news module: keep only articles that truly mention a held position or a
 * watched symbol (skipped when there's neither, since the fallback query is generic market news,
 * not symbol-specific), tag each survivor with what it matched, then merge duplicates/same-event
 * coverage.
 */
export function processNewsArticles<T extends RawNewsArticle>(
  articles: T[],
  state: PortfolioState,
  holdingNames: Record<string, string> = {},
  watchedSymbols: NewsWatchSymbol[] = [],
): ProcessedNewsArticle[] {
  const holdingTerms = newsHoldingTermGroups(state, holdingNames, watchedSymbols)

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

/**
 * Turns the /api/news failure's HTTP status into a message that actually distinguishes "not
 * configured" from "temporarily down / quota used up" — a single generic message for every failure
 * mode (the previous behavior) left no way to tell a NewsAPI outage from a spent daily quota from a
 * missing API key, all of which look identical to a user as "沒有新聞出現".
 */
export function newsFetchErrorMessage(statusCode: number | undefined): string {
  if (statusCode === 503) return '尚未設定新聞來源 API 金鑰，請確認伺服器環境變數設定。'
  if (statusCode === 400) return '新聞搜尋條件目前無效，請確認持股與留意清單設定。'
  return '新聞來源目前抓不到，可能是每日額度已用完或暫時無法連線，請晚點再試。'
}
