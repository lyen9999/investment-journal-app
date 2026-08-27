<script setup lang="ts">
import { computed } from 'vue'
import type { AssetSnapshot } from '../../utils/asset-snapshots'

const props = defineProps<{
  snapshots: AssetSnapshot[]
}>()

const orderedSnapshots = computed(() =>
  [...props.snapshots].sort((left, right) => left.snapshotDate.localeCompare(right.snapshotDate)),
)

const latestSnapshot = computed(() => orderedSnapshots.value.at(-1) ?? null)
const firstSnapshot = computed(() => orderedSnapshots.value[0] ?? null)
const change = computed(() =>
  latestSnapshot.value && firstSnapshot.value
    ? latestSnapshot.value.totalValue - firstSnapshot.value.totalValue
    : null,
)

const chartPoints = computed(() => {
  const values = orderedSnapshots.value.map((snapshot) => snapshot.totalValue)
  if (values.length === 0) return ''

  const minimum = Math.min(...values)
  const maximum = Math.max(...values)
  const spread = maximum - minimum || 1

  return values.map((value, index) => {
    const x = values.length === 1 ? 160 : 12 + (index / (values.length - 1)) * 296
    const y = 128 - ((value - minimum) / spread) * 104
    return `${x},${y}`
  }).join(' ')
})

function formatMoney(value: number): string {
  return `NT$ ${Math.round(value).toLocaleString('en-US')}`
}

function formatDate(value: string): string {
  return value.replaceAll('-', '.')
}
</script>

<template>
  <div v-if="latestSnapshot" class="snapshot-chart">
    <div class="snapshot-summary">
      <div><span>最新總資產</span><strong>{{ formatMoney(latestSnapshot.totalValue) }}</strong></div>
      <div><span>期間變化</span><strong :class="{ positive: (change ?? 0) > 0, negative: (change ?? 0) < 0 }">{{ change === null ? '—' : `${change >= 0 ? '+' : '−'}${formatMoney(Math.abs(change))}` }}</strong></div>
    </div>
    <svg class="snapshot-line" viewBox="0 0 320 140" role="img" :aria-label="`最近 ${orderedSnapshots.length} 天資產快照趨勢`">
      <line x1="12" y1="128" x2="308" y2="128" class="snapshot-axis"></line>
      <polyline :points="chartPoints" class="snapshot-path"></polyline>
    </svg>
    <div class="snapshot-dates"><span>{{ formatDate(firstSnapshot?.snapshotDate ?? '') }}</span><span>{{ formatDate(latestSnapshot.snapshotDate) }}</span></div>
  </div>
  <p v-else class="snapshot-empty">第一筆快照會在登入並完成行情更新後留下。</p>
</template>

<style scoped>
.snapshot-chart { margin-top: 18px; }
.snapshot-summary { display: flex; justify-content: space-between; gap: 16px; }
.snapshot-summary div { display: grid; gap: 3px; }
.snapshot-summary div:last-child { text-align: right; }
.snapshot-summary span, .snapshot-dates { color: var(--quiet); font-family: var(--mono); font-size: 9px; }
.snapshot-summary strong { font-family: var(--mono); font-size: 13px; font-weight: 600; }
.positive { color: var(--leaf); }
.negative { color: var(--terracotta); }
.snapshot-line { display: block; width: 100%; height: auto; margin-top: 14px; }
.snapshot-axis { stroke: var(--line-light); stroke-width: 1; }
.snapshot-path { fill: none; stroke: var(--sky); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.snapshot-dates { display: flex; justify-content: space-between; margin-top: 2px; }
.snapshot-empty { margin: 20px 0 0; color: var(--muted); font-size: 11px; }
</style>
