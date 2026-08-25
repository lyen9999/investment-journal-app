import { createError, getQuery } from 'h3'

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

    const articles = (response.articles ?? [])
      .map((article) => ({
        source: cleanText(article.source?.name, 80),
        title: cleanText(article.title, 240),
        description: cleanText(article.description, 500),
        url: cleanText(article.url, 500),
        publishedAt: cleanText(article.publishedAt, 40),
      }))
      .filter((article) => article.title && /^https?:\/\//.test(article.url))

    return {
      query,
      articles,
      fetchedAt: new Date().toISOString(),
    }
  } catch {
    throw createError({
      statusCode: 502,
      statusMessage: '新聞來源暫時無法更新',
    })
  }
})
