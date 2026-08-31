<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AssetSnapshot } from '../../utils/asset-snapshots'

const props = defineProps<{
  snapshots: AssetSnapshot[]
}>()

const showDetails = ref(false)

const orderedSnapshots = computed(() =>
  [...props.snapshots].sort((left, right) => left.snapshotDate.localeCompare(right.snapshotDate)),
)

const recentFirstSnapshots = computed(() => [...orderedSnapshots.value].reverse())
const latestSnapshot = computed(() => orderedSnapshots.value.at(-1) ?? null)
const firstSnapshot = computed(() => orderedSnapshots.value[0] ?? null)
const hasHistory = computed(() => orderedSnapshots.value.length >= 2)
const change = computed(() =>
  hasHistory.value && latestSnapshot.value && firstSnapshot.value
    ? latestSnapshot.value.totalValue - firstSnapshot.value.totalValue
    : null,
)

const chartPoints = computed(() => {
  if (!hasHistory.value) return ''

  const values = orderedSnapshots.value.map((snapshot) => snapshot.totalValue)
  const minimum = Math.min(...values)
  const maximum = Math.max(...values)
  const spread = maximum - minimum || 1

  return values.map((value, index) => {
    const x = 12 + (index / (values.length - 1)) * 296
    const y = 128 - ((value - minimum) / spread) * 104
    return `${x},${y}`
  }).join(' ')
})

function formatMoney(value: number): string {
  return `NT$ ${Math.round(value).toLocaleString('en-US')}`
}

function formatSignedMoney(value: number | null): string {
  if (value === null) return '資料未提供'
  return `${value >= 0 ? '+' : '−'}${formatMoney(Math.abs(value))}`
}

function formatDate(value: string): string {
  return value.replaceAll('-', '.')
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('zh-TW', {
    dateStyle: 'short',
    timeStyle: 'short',
    hour12: false,
    timeZone: 'Asia/Taipei',
  }).format(new Date(value))
}
</script>

<template>
  <div v-if="latestSnapshot" class="snapshot-chart">
    <button
      class="snapshot-chart-trigger"
      type="button"
      aria-controls="asset-snapshot-details"
      :aria-expanded="showDetails"
      @click="showDetails = !showDetails"
    >
      <span class="snapshot-toggle-title">查看每日資產明細</span>
      <span class="snapshot-toggle-hint">點擊圖表或按 Enter 展開</span>
      <span class="snapshot-summary">
        <span class="snapshot-summary-item">
          <span>最新總資產</span>
          <strong>{{ formatMoney(latestSnapshot.totalValue) }}</strong>
        </span>
        <span class="snapshot-summary-item">
          <span>最新未實現損益</span>
          <strong :class="{ positive: (latestSnapshot.unrealizedPnl ?? 0) > 0, negative: (latestSnapshot.unrealizedPnl ?? 0) < 0 }">
            {{ formatSignedMoney(latestSnapshot.unrealizedPnl) }}
          </strong>
        </span>
        <span class="snapshot-summary-item">
          <span>期間變化</span>
          <strong :class="{ positive: (change ?? 0) > 0, negative: (change ?? 0) < 0 }">
            {{ change === null ? '—' : `${change >= 0 ? '+' : '−'}${formatMoney(Math.abs(change))}` }}
          </strong>
        </span>
      </span>
      <span v-if="!hasHistory" class="snapshot-empty">目前只有 1 筆資料，至少需要 2 個日期才顯示趨勢線。</span>
      <svg
        v-else
        class="snapshot-line"
        viewBox="0 0 320 140"
        role="img"
        :aria-label="`最近 ${orderedSnapshots.length} 天資產總額趨勢`"
      >
        <line x1="12" y1="128" x2="308" y2="128" class="snapshot-axis"></line>
        <polyline :points="chartPoints" class="snapshot-path"></polyline>
      </svg>
      <span v-if="hasHistory" class="snapshot-dates">
        <span>{{ formatDate(firstSnapshot?.snapshotDate ?? '') }}</span>
        <span>{{ formatDate(latestSnapshot.snapshotDate) }}</span>
      </span>
    </button>

    <div v-if="showDetails" id="asset-snapshot-details" class="snapshot-detail-list">
      <article v-for="snapshot in recentFirstSnapshots" :key="snapshot.id" class="snapshot-detail">
        <div class="snapshot-detail-head">
          <time :datetime="snapshot.snapshotDate">資料日期 {{ formatDate(snapshot.snapshotDate) }}</time>
          <span>更新時間 {{ formatDateTime(snapshot.createdAt) }}</span>
        </div>
        <dl class="snapshot-detail-values">
          <div>
            <dt>總資產</dt>
            <dd>{{ formatMoney(snapshot.totalValue) }}</dd>
          </div>
          <div>
            <dt>未實現損益</dt>
            <dd :class="{ positive: (snapshot.unrealizedPnl ?? 0) > 0, negative: (snapshot.unrealizedPnl ?? 0) < 0 }">
              {{ formatSignedMoney(snapshot.unrealizedPnl) }}
            </dd>
          </div>
        </dl>
        <p class="snapshot-source">資料來源：{{ snapshot.source ?? '舊快照未記錄' }}</p>
      </article>
    </div>
  </div>
  <p v-else class="snapshot-empty">第一筆快照會在登入並完成行情更新後留下。</p>
</template>

<style scoped>
.snapshot-chart { margin-top: 18px; }
.snapshot-chart-trigger {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  color: inherit;
  text-align: left;
  background: transparent;
  cursor: pointer;
  font: inherit;
}
.snapshot-chart-trigger:focus-visible { outline: 2px solid var(--sky); outline-offset: 5px; }
.snapshot-toggle-title { display: inline-block; font-size: 12px; font-weight: 600; }
.snapshot-toggle-hint { margin-left: 8px; color: var(--quiet); font-size: 10px; }
.snapshot-summary { display: flex; justify-content: space-between; gap: 16px; margin-top: 12px; }
.snapshot-summary-item { display: grid; gap: 3px; }
.snapshot-summary-item:last-child { text-align: right; }
.snapshot-summary-item > span,
.snapshot-dates,
.snapshot-detail-head,
.snapshot-detail-values dt,
.snapshot-source {
  color: var(--quiet);
  font-family: var(--mono);
  font-size: 9px;
}
.snapshot-summary-item strong { font-family: var(--mono); font-size: 13px; font-weight: 600; }
.positive { color: var(--leaf); }
.negative { color: var(--terracotta); }
.snapshot-line { display: block; width: 100%; height: auto; margin-top: 14px; }
.snapshot-axis { stroke: var(--line-light); stroke-width: 1; }
.snapshot-path { fill: none; stroke: var(--sky); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.snapshot-dates { display: flex; justify-content: space-between; margin-top: 2px; }
.snapshot-empty { display: block; margin: 16px 0 0; color: var(--muted); font-size: 11px; }
.snapshot-detail-list { display: grid; gap: 12px; margin-top: 18px; }
.snapshot-detail { padding-top: 12px; border-top: 1px solid var(--line-light); }
.snapshot-detail-head { display: flex; justify-content: space-between; gap: 12px; }
.snapshot-detail-values { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 12px 0 0; }
.snapshot-detail-values div { display: grid; gap: 3px; }
.snapshot-detail-values dd { margin: 0; font-family: var(--mono); font-size: 13px; font-weight: 600; }
.snapshot-source { margin: 10px 0 0; }

@media (max-width: 520px) {
  .snapshot-summary { align-items: end; gap: 8px; }
  .snapshot-summary-item > span { font-size: 8px; }
  .snapshot-summary-item strong { font-size: 11px; }
  .snapshot-detail-head { display: grid; gap: 4px; }
}
</style>
