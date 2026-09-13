import { createError, getQuery } from 'h3'
import { createTtlCache } from '../utils/ttl-cache'

interface NewsApiArticle {
  source?: { name?: string | null }
  title?: string | null
  description?: string | null
  url?: string | null
  publishedAt?: string | null
}

interface NewsApiResponse {
  status?: string
  message?: string
  articles?: NewsApiArticle[]
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

interface NewsFeedResult {
  articles: ReturnType<typeof mapArticles>
  fetchedAt: string
}

function mapArticles(articles: NewsApiArticle[] | undefined) {
  return (articles ?? [])
    .map((article) => ({
      source: cleanText(article.source?.name, 80),
      title: cleanText(article.title, 240),
      description: cleanText(article.description, 500),
      url: cleanText(article.url, 500),
      publishedAt: cleanText(article.publishedAt, 40),
    }))
    .filter((article) => article.title && /^https?:\/\//.test(article.url))
}

// ponytail: process-local cache is enough for this small MVP (see createRateLimiter for the same
// tradeoff). NewsAPI's free plan caps out at 100 requests/day, and loadNewsSummary() on the client
// re-fetches on every page load / login / trade — caching identical queries for a while meaningfully
// cuts real calls against that quota without making the news feel stale (articles above are already
// ~3 days old, and displayed staleness is judged client-side by NEWS_STALE_AFTER_MS).
const NEWS_CACHE_TTL_MS = 20 * 60_000
const newsCache = createTtlCache<NewsFeedResult>({ ttlMs: NEWS_CACHE_TTL_MS })

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  if (!config.newsApiKey) {
    throw createError({
      statusCode: 503,
      statusMessage: '尚未設定新聞來源 API 金鑰',
    })
  }

  const query = cleanText(getQuery(event).q, 500)
  if (!query) {
    throw createError({
      statusCode: 400,
      statusMessage: '缺少新聞搜尋關鍵字',
    })
  }

  const cached = newsCache.get(query)
  if (cached) return { query, ...cached }

  const from = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()

  try {
    const response = await $fetch<NewsApiResponse>('https://newsapi.org/v2/everything', {
      headers: { 'X-Api-Key': config.newsApiKey },
      query: {
        q: query,
        from,
        searchIn: 'title,description',
        sortBy: 'relevancy',
        pageSize: 8,
      },
    })

    if (response.status !== 'ok') throw new Error(response.message || 'NewsAPI 回傳錯誤')

    const result: NewsFeedResult = {
      articles: mapArticles(response.articles),
      fetchedAt: new Date().toISOString(),
    }
    newsCache.set(query, result)

    return { query, ...result }
  } catch {
    throw createError({
      statusCode: 502,
      statusMessage: '新聞來源暫時無法更新',
    })
  }
})
