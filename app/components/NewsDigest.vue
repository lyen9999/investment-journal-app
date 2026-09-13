<script setup lang="ts">
interface NewsArticle {
  source: string
  title: string
  description: string
  url: string
  publishedAt: string
  translatedTitle?: string
  matchedHoldingLabels: string[]
  relatedCount: number
  relatedSources: string[]
}

interface NewsSummary {
  conclusion: string
  highlights: string[]
  disclaimer: string
  translatedTitles: string[]
  generatedAt: string
  format: 'paragraph' | 'bullets'
}

const props = defineProps<{
  articles: NewsArticle[]
  summary: NewsSummary
  loading: boolean
  error: string
  fetchedAt: string
  stale: boolean
  staleMessage: string
}>()

const emit = defineEmits<{
  refresh: []
}>()

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '日期未知'

  return new Intl.DateTimeFormat('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Taipei',
  }).format(date)
}
</script>

<template>
  <section id="news" class="module news-module" aria-labelledby="news-title">
    <div class="module-head">
      <div class="module-title">
        <span class="number" aria-hidden="true">08</span>
        <div>
          <p class="label">今天的新聞</p>
          <h2 id="news-title">AI 幫你整理新聞</h2>
        </div>
      </div>
      <div class="news-actions">
        <button class="portfolio-button news-refresh-button" type="button" :disabled="props.loading" @click="emit('refresh')">
          {{ props.loading ? '更新中…' : '更新新聞' }}
        </button>
        <span class="tag">{{ loading ? '整理中…' : `${articles.length} 則新聞` }}</span>
      </div>
    </div>

    <p v-if="loading" class="summary-lead">正在整理和你有關的新聞…</p>
    <p v-else-if="error" class="summary-lead news-placeholder">今天的新聞摘要還沒準備好，晚點再試。</p>
    <p v-else class="summary-lead">{{ summary.conclusion }}</p>
    <p v-if="error" class="summary-note summary-warning" role="status">{{ error }}</p>
    <p v-else-if="stale" class="summary-note summary-warning" role="status">{{ staleMessage }}</p>
    <p v-else class="summary-note">{{ summary.disclaimer }}</p>

    <details v-if="summary.highlights.length > 0" class="summary-details">
      <summary>看看新聞重點</summary>
      <ul v-if="summary.format === 'bullets'">
        <li v-for="highlight in summary.highlights" :key="highlight">{{ highlight }}</li>
      </ul>
      <div v-else class="summary-paragraphs">
        <p v-for="highlight in summary.highlights" :key="highlight">{{ highlight }}</p>
      </div>
    </details>

    <div v-if="articles.length > 0" class="news-list">
      <a
        v-for="article in articles"
        :key="article.url"
        class="news-card"
        :href="article.url"
        target="_blank"
        rel="noopener noreferrer"
      >
        <div>
          <strong>{{ article.translatedTitle || article.title }}</strong>
          <span>
            {{ article.source || '來源未提供' }} · {{ formatDate(article.publishedAt) }}
            <template v-if="article.relatedCount > 1">· 共 {{ article.relatedCount }} 則相關報導</template>
          </span>
          <span v-if="article.matchedHoldingLabels.length > 0" class="news-holding-tags">
            <span v-for="label in article.matchedHoldingLabels" :key="label" class="news-holding-tag">{{ label }}</span>
          </span>
        </div>
        <span class="news-arrow" aria-hidden="true">↗</span>
      </a>
    </div>
    <p v-else-if="!loading" class="transaction-empty-copy">目前找不到和持股有關的新聞。</p>

    <p v-if="fetchedAt" class="footnote">新聞資料更新於 {{ formatDate(fetchedAt) }}；點標題可以閱讀原文。</p>
  </section>
</template>

<style scoped>
.news-module {
  scroll-margin-top: 20px;
}

.news-placeholder {
  color: var(--muted);
}

.summary-paragraphs {
  display: grid;
  gap: 8px;
  margin-top: 12px;
}

.summary-paragraphs p {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
}

.news-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}

.news-refresh-button {
  min-height: 25px;
  cursor: var(--cur-refresh, pointer);
}

.news-list {
  display: grid;
  margin-top: 21px;
  border-top: 1px solid var(--line-light);
}

.news-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 13px 0;
  border-bottom: 1px solid var(--line-light);
  cursor: var(--cur-expand, pointer);
}

.news-card:hover strong {
  color: var(--terracotta);
}

.news-card > div {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.news-card strong {
  color: var(--ink);
  font-size: 11px;
  font-weight: 650;
}

.news-card span {
  color: var(--quiet);
  font-family: var(--mono);
  font-size: 9px;
}

.news-holding-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.news-holding-tag {
  padding: 1px 6px;
  border: 1px solid var(--line-light);
  border-radius: 999px;
  color: var(--ink);
  font-family: var(--sans);
  font-size: 9px;
}

.news-arrow {
  flex: 0 0 auto;
  color: var(--terracotta) !important;
  font-family: var(--sans) !important;
  font-size: 16px !important;
}
</style>
