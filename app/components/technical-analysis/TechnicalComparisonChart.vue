<script setup lang="ts">
import { computed } from 'vue'
import { normalizeTechnicalSeriesByDate, type TechnicalSeries } from '../../utils/technical-analysis'

const props = defineProps<{
  series: TechnicalSeries[]
}>()

const width = 960
const height = 250
const plot = { left: 56, right: 18, top: 18, bottom: 28 }
const colors = ['var(--sky)', 'var(--terracotta)', 'var(--leaf)']

const comparison = computed(() => normalizeTechnicalSeriesByDate(props.series))
const normalized = computed(() => comparison.value.series)
const dates = computed(() => comparison.value.dates)

const domain = computed(() => {
  const values = normalized.value.flatMap((item) => item.values.filter((value): value is number => value !== null))
  const min = values.length > 0 ? Math.min(...values) : 0
  const max = values.length > 0 ? Math.max(...values) : 100
  const padding = Math.max((max - min) * 0.1, 2)
  return { min: min - padding, max: max + padding }
})

const ticks = computed(() => Array.from({ length: 5 }, (_, index) => {
  const ratio = index / 4
  const value = domain.value.max - (domain.value.max - domain.value.min) * ratio
  return { value, y: plot.top + (height - plot.top - plot.bottom) * ratio }
}))

const paths = computed(() => normalized.value.map((item) => ({
  ...item,
  path: linePath(item.values, (value) => valueY(value)),
})))

function valueX(index: number, length: number): number {
  const plotWidth = width - plot.left - plot.right
  return plot.left + (length <= 1 ? plotWidth / 2 : (index / (length - 1)) * plotWidth)
}

function valueY(value: number): number {
  const { min, max } = domain.value
  return plot.top + ((max - value) / (max - min || 1)) * (height - plot.top - plot.bottom)
}

function linePath(values: Array<number | null>, y: (value: number) => number): string {
  let path = ''
  let started = false
  values.forEach((value, index) => {
    if (value === null) {
      started = false
      return
    }
    const command = started ? 'L' : 'M'
    path += `${command}${valueX(index, values.length).toFixed(2)} ${y(value).toFixed(2)} `
    started = true
  })
  return path.trim()
}

function formatIndex(value: number): string {
  return value.toFixed(0)
}
</script>

<template>
  <section class="comparison-chart" aria-labelledby="comparison-chart-title">
    <div class="comparison-head">
      <div>
        <p class="technical-label">用同一個起點看變化</p>
        <h2 id="comparison-chart-title">相對績效（起點 100）</h2>
      </div>
      <div class="comparison-legend" aria-label="比較標的">
        <span v-for="(item, index) in paths" :key="item.key">
          <i :style="{ backgroundColor: colors[index % colors.length] }" aria-hidden="true"></i>
          {{ item.symbol }}
        </span>
      </div>
    </div>

    <div v-if="dates.length > 0" class="comparison-frame">
      <svg class="comparison-svg" :viewBox="`0 0 ${width} ${height}`" role="img" aria-labelledby="comparison-chart-title">
        <g aria-hidden="true">
          <line v-for="tick in ticks" :key="tick.y" class="comparison-grid" :x1="plot.left" :x2="width - plot.right" :y1="tick.y" :y2="tick.y" />
          <text v-for="tick in ticks" :key="`label-${tick.y}`" class="comparison-axis-label" :x="plot.left - 9" :y="tick.y + 3" text-anchor="end">{{ formatIndex(tick.value) }}</text>
        </g>
        <path
          v-for="(item, index) in paths"
          :key="item.key"
          class="comparison-path"
          :d="item.path"
          :stroke="colors[index % colors.length]"
        />
        <line class="comparison-baseline" :x1="plot.left" :x2="width - plot.right" :y1="valueY(100)" :y2="valueY(100)" />
      </svg>
    </div>
    <p v-else class="comparison-empty">所選標的沒有重疊的交易日，暫時無法比較。</p>
    <p class="comparison-note">以所有標的共同的第一個交易日設為 100；這是相對變化，不是報酬保證。</p>
  </section>
</template>

<style scoped>
.comparison-chart {
  display: grid;
  gap: 13px;
  margin-top: 16px;
  padding: 22px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
}

.comparison-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; }
.technical-label { margin: 0 0 4px; color: var(--quiet); font-size: 10px; }
.comparison-head h2 { margin: 0; color: var(--foreground, var(--ink)); font-size: 20px; }
.comparison-legend { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px 14px; color: var(--muted); font-family: var(--mono); font-size: 10px; }
.comparison-legend span { display: inline-flex; align-items: center; gap: 6px; }
.comparison-legend i { width: 8px; height: 8px; border-radius: 50%; }
.comparison-frame { overflow-x: auto; }
.comparison-svg { display: block; width: 100%; min-width: 680px; height: auto; overflow: visible; }
.comparison-grid { stroke: var(--line-light); stroke-width: 1; vector-effect: non-scaling-stroke; }
.comparison-axis-label { fill: var(--quiet); font-family: var(--mono); font-size: 10px; }
.comparison-path { fill: none; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.comparison-baseline { stroke: var(--muted); stroke-dasharray: 4 4; stroke-width: 1; vector-effect: non-scaling-stroke; }
.comparison-empty { margin: 0; padding: 22px 0; color: var(--quiet); font-size: 11px; }
.comparison-note { margin: 0; color: var(--quiet); font-size: 10px; }

@media (max-width: 720px) {
  .comparison-chart { padding: 18px; }
  .comparison-head { display: grid; gap: 10px; }
  .comparison-legend { justify-content: flex-start; }
}
</style>
