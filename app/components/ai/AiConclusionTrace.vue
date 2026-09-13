<script setup lang="ts">
import type { TodayConclusionDetail, TodayConclusionSourceRef } from '../../utils/ai-conclusion'

const props = defineProps<{
  details: TodayConclusionDetail[]
  format: 'paragraph' | 'bullets'
}>()

const emit = defineEmits<{
  'open-source': [source: TodayConclusionSourceRef]
}>()

function sourceHref(source: TodayConclusionSourceRef): string {
  if (source.sourceType === 'journal_note') return `#journal-entry-${source.sourceId}`
  if (source.sourceId === 'portfolio-cash-details') return '#portfolio-cash-details'
  const holding = /^holding:(TW|US):([A-Z0-9._-]{1,20})$/u.exec(source.sourceId)
  if (holding) return `#holding-detail-${`${holding[1]}:${holding[2]}`.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return '#portfolio-details'
}

function openSource(source: TodayConclusionSourceRef): void {
  emit('open-source', source)
}
</script>

<template>
  <details v-if="props.details.length > 0" class="summary-details ai-trace-details">
    <summary>看完整整理與資料依據</summary>
    <ul class="ai-trace-list" :class="{ 'ai-trace-list--paragraph': props.format === 'paragraph' }">
      <li v-for="(detail, index) in props.details" :key="`${index}-${detail.text}`">
        <p class="ai-trace-text">{{ detail.text }}</p>
        <div v-if="detail.sourceRefs.length > 0" class="ai-trace-sources" aria-label="支持資料">
          <span class="ai-trace-source-label">支持資料</span>
          <a
            v-for="source in detail.sourceRefs"
            :key="`${source.sourceType}-${source.sourceId}`"
            :href="sourceHref(source)"
            :aria-label="`回到${source.displayLabel}`"
            @click.prevent="openSource(source)"
          >
            {{ source.displayLabel }}
          </a>
        </div>
        <p v-else class="ai-trace-missing">這個重點沒有保存來源識別。</p>
      </li>
    </ul>
  </details>
</template>

<style scoped>
.ai-trace-list {
  display: grid;
  gap: 12px;
  margin: 12px 0 0;
  padding-left: 18px;
}

.ai-trace-list--paragraph {
  padding-left: 0;
  list-style: none;
}

.ai-trace-text {
  margin: 0;
  line-height: 1.65;
}

.ai-trace-sources {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 8px;
}

.ai-trace-source-label {
  color: var(--muted);
  font-family: var(--mono);
  font-size: 10px;
}

.ai-trace-sources a {
  min-height: 28px;
  padding: 4px 8px;
  border: 1px solid var(--line-light);
  border-radius: 999px;
  color: var(--green);
  line-height: 18px;
}

.ai-trace-sources a:focus-visible {
  outline: 2px solid var(--green);
  outline-offset: 2px;
}

.ai-trace-missing {
  margin: 8px 0 0;
  color: var(--ochre);
  font-size: 11px;
}
</style>
