<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import {
  calculateTechnicalIndicators,
  type TechnicalBar,
  type TechnicalIndicatorVisibility,
  type TechnicalSeries,
  type TechnicalTimeframe,
} from '../../utils/technical-analysis'

const props = defineProps<{
  series: TechnicalSeries | null
  timeframe: TechnicalTimeframe
  visibility: TechnicalIndicatorVisibility
}>()

const width = 960
const height = 540
const plotLeft = 60
const plotRight = 18
const plotWidth = width - plotLeft - plotRight
const panes = {
  price: { top: 18, height: 222 },
  volume: { top: 256, height: 58 },
  rsi: { top: 334, height: 78 },
  macd: { top: 432, height: 86 },
}

const bars = computed(() => props.series?.bars ?? [])
const indicators = computed(() => calculateTechnicalIndicators(bars.value))
const maxIndex = computed(() => Math.max(0, bars.value.length - 1))
const selectedIndex = shallowRef(0)
const currentIndex = computed(() => Math.min(maxIndex.value, Math.max(0, selectedIndex.value)))
const currentBar = computed(() => bars.value[currentIndex.value] ?? null)
const selectedIndicatorValues = computed(() => ({
  ma5: indicators.value.ma5[currentIndex.value] ?? null,
  ma20: indicators.value.ma20[currentIndex.value] ?? null,
  ma60: indicators.value.ma60[currentIndex.value] ?? null,
  rsi: indicators.value.rsi[currentIndex.value] ?? null,
  macd: indicators.value.macd.macd[currentIndex.value] ?? null,
  signal: indicators.value.macd.signal[currentIndex.value] ?? null,
}))

watch(() => `${props.series?.key ?? ''}:${props.series?.bars.length ?? 0}:${props.timeframe}`, () => {
  selectedIndex.value = maxIndex.value
}, { immediate: true })

const priceDomain = computed(() => {
  const values = bars.value.flatMap((bar) => [bar.high, bar.low])
  if (props.visibility.ma5) values.push(...finiteValues(indicators.value.ma5))
  if (props.visibility.ma20) values.push(...finiteValues(indicators.value.ma20))
  if (props.visibility.ma60) values.push(...finiteValues(indicators.value.ma60))
  if (props.visibility.bollinger) values.push(...finiteValues(indicators.value.bollinger.upper), ...finiteValues(indicators.value.bollinger.lower))
  const min = values.length > 0 ? Math.min(...values) : 0
  const max = values.length > 0 ? Math.max(...values) : 100
  const padding = Math.max((max - min) * 0.08, max * 0.01, 1)
  return { min: min - padding, max: max + padding }
})

const priceTicks = computed(() => Array.from({ length: 5 }, (_, index) => {
  const ratio = index / 4
  const value = priceDomain.value.max - (priceDomain.value.max - priceDomain.value.min) * ratio
  return { value, y: panes.price.top + panes.price.height * ratio }
}))

const candles = computed(() => bars.value.map((bar, index) => {
  const openY = priceY(bar.open)
  const closeY = priceY(bar.close)
  return {
    date: bar.date,
    x: valueX(index),
    highY: priceY(bar.high),
    lowY: priceY(bar.low),
    bodyY: Math.min(openY, closeY),
    bodyHeight: Math.max(1.5, Math.abs(openY - closeY)),
    up: bar.close >= bar.open,
  }
}))

const volumeBars = computed(() => {
  const maxVolume = Math.max(...bars.value.map((bar) => bar.volume ?? 0), 1)
  return bars.value.map((bar, index) => {
    const height = ((bar.volume ?? 0) / maxVolume) * panes.volume.height
    return {
      date: bar.date,
      x: valueX(index),
      y: panes.volume.top + panes.volume.height - height,
      height,
      up: bar.close >= bar.open,
    }
  })
})

const candleWidth = computed(() => Math.max(2, Math.min(14, plotWidth / Math.max(bars.value.length, 1) * 0.58)))

const macdDomain = computed(() => {
  const values = [
    ...finiteValues(indicators.value.macd.macd),
    ...finiteValues(indicators.value.macd.signal),
    ...finiteValues(indicators.value.macd.histogram),
  ]
  const max = Math.max(...values.map((value) => Math.abs(value)), 1)
  return { min: -max * 1.15, max: max * 1.15 }
})

const macdBars = computed(() => indicators.value.macd.histogram
  .map((value, index) => value === null ? null : {
    date: bars.value[index]?.date ?? String(index),
    x: valueX(index) - candleWidth.value / 2,
    y: Math.min(macdY(value), macdY(0)),
    height: Math.max(1, Math.abs(macdY(value) - macdY(0))),
    positive: value >= 0,
  })
  .filter((bar): bar is NonNullable<typeof bar> => Boolean(bar)))

const selectedX = computed(() => valueX(currentIndex.value))

const ma5Path = computed(() => linePath(indicators.value.ma5, priceY))
const ma20Path = computed(() => linePath(indicators.value.ma20, priceY))
const ma60Path = computed(() => linePath(indicators.value.ma60, priceY))
const bollingerUpperPath = computed(() => linePath(indicators.value.bollinger.upper, priceY))
const bollingerMiddlePath = computed(() => linePath(indicators.value.bollinger.middle, priceY))
const bollingerLowerPath = computed(() => linePath(indicators.value.bollinger.lower, priceY))
const rsiPath = computed(() => linePath(indicators.value.rsi, rsiY))
const macdPath = computed(() => linePath(indicators.value.macd.macd, macdY))
const signalPath = computed(() => linePath(indicators.value.macd.signal, macdY))

function valueX(index: number): number {
  return plotLeft + (maxIndex.value <= 0 ? plotWidth / 2 : (index / maxIndex.value) * plotWidth)
}

function priceY(value: number): number {
  return panes.price.top + ((priceDomain.value.max - value) / (priceDomain.value.max - priceDomain.value.min || 1)) * panes.price.height
}

function rsiY(value: number): number {
  return panes.rsi.top + ((100 - value) / 100) * panes.rsi.height
}

function macdY(value: number): number {
  return panes.macd.top + ((macdDomain.value.max - value) / (macdDomain.value.max - macdDomain.value.min || 1)) * panes.macd.height
}

function linePath(values: Array<number | null>, y: (value: number) => number): string {
  let path = ''
  let started = false
  values.forEach((value, index) => {
    if (value === null) {
      started = false
      return
    }
    path += `${started ? 'L' : 'M'}${valueX(index).toFixed(2)} ${y(value).toFixed(2)} `
    started = true
  })
  return path.trim()
}

function finiteValues(values: Array<number | null>): number[] {
  return values.filter((value): value is number => value !== null && Number.isFinite(value))
}

function pickIndex(event: PointerEvent): void {
  if (bars.value.length === 0) return
  const svg = event.currentTarget as SVGSVGElement
  const rect = svg.getBoundingClientRect()
  const svgX = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * width
  const index = Math.round(((svgX - plotLeft) / plotWidth) * maxIndex.value)
  selectedIndex.value = Math.min(maxIndex.value, Math.max(0, index))
}

function handlePointerMove(event: PointerEvent): void {
  if (event.pointerType !== 'touch') pickIndex(event)
}

function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 }).format(value)
}

function formatIndicator(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return value.toFixed(2)
}

function formatVolume(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(1)} 億`
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`
  return value.toFixed(0)
}

function timeframeLabel(timeframe: TechnicalTimeframe): string {
  return timeframe === 'day' ? '日線' : timeframe === 'week' ? '週線' : '月線'
}
</script>

<template>
  <section v-if="series && bars.length > 0" class="technical-chart" aria-labelledby="technical-price-title">
    <div class="technical-chart-head">
      <div>
        <p class="technical-label">{{ timeframeLabel(timeframe) }}・{{ series.market }}</p>
        <h2 id="technical-price-title"><span>{{ series.symbol }}</span> 價格與指標</h2>
      </div>
      <div class="technical-chart-latest">
        <strong>{{ formatPrice(currentBar?.close) }}</strong>
        <span>{{ currentBar?.date }}</span>
      </div>
    </div>

    <div class="technical-chart-frame">
      <svg
        class="technical-chart-svg"
        :viewBox="`0 0 ${width} ${height}`"
        role="img"
        :aria-label="`${series.symbol} ${timeframeLabel(timeframe)} K 線與技術指標`"
        @pointerdown="pickIndex"
        @pointermove="handlePointerMove"
      >
        <g aria-hidden="true">
          <line v-for="tick in priceTicks" :key="`price-${tick.y}`" class="technical-grid" :x1="plotLeft" :x2="width - plotRight" :y1="tick.y" :y2="tick.y" />
          <text v-for="tick in priceTicks" :key="`price-label-${tick.y}`" class="technical-axis-label" :x="plotLeft - 9" :y="tick.y + 3" text-anchor="end">{{ formatPrice(tick.value) }}</text>
          <text class="technical-pane-label" :x="plotLeft" :y="panes.price.top + 12">價格</text>
          <text v-if="visibility.volume" class="technical-pane-label" :x="plotLeft" :y="panes.volume.top + 12">成交量</text>
          <text v-if="visibility.rsi" class="technical-pane-label" :x="plotLeft" :y="panes.rsi.top + 12">RSI 14</text>
          <text v-if="visibility.macd" class="technical-pane-label" :x="plotLeft" :y="panes.macd.top + 12">MACD 12・26・9</text>
        </g>

        <g v-if="visibility.bollinger" aria-hidden="true">
          <path class="technical-bollinger technical-bollinger-upper" :d="bollingerUpperPath" />
          <path class="technical-bollinger technical-bollinger-middle" :d="bollingerMiddlePath" />
          <path class="technical-bollinger technical-bollinger-lower" :d="bollingerLowerPath" />
        </g>

        <g aria-hidden="true">
          <line v-for="candle in candles" :key="`wick-${candle.date}`" :class="['technical-candle-wick', candle.up ? 'technical-up' : 'technical-down']" :x1="candle.x" :x2="candle.x" :y1="candle.highY" :y2="candle.lowY" />
          <rect v-for="candle in candles" :key="`body-${candle.date}`" :class="['technical-candle-body', candle.up ? 'technical-up' : 'technical-down']" :x="candle.x - candleWidth / 2" :y="candle.bodyY" :width="candleWidth" :height="candle.bodyHeight" rx="1" />
        </g>

        <g v-if="visibility.ma5" aria-hidden="true"><path class="technical-line technical-ma5" :d="ma5Path" /></g>
        <g v-if="visibility.ma20" aria-hidden="true"><path class="technical-line technical-ma20" :d="ma20Path" /></g>
        <g v-if="visibility.ma60" aria-hidden="true"><path class="technical-line technical-ma60" :d="ma60Path" /></g>

        <g v-if="visibility.volume" aria-hidden="true">
          <rect v-for="bar in volumeBars" :key="`volume-${bar.date}`" :class="['technical-volume-bar', bar.up ? 'technical-up-fill' : 'technical-down-fill']" :x="bar.x - candleWidth / 2" :y="bar.y" :width="candleWidth" :height="bar.height" rx="1" />
        </g>

        <g v-if="visibility.rsi" aria-hidden="true">
          <line class="technical-reference-line" :x1="plotLeft" :x2="width - plotRight" :y1="rsiY(70)" :y2="rsiY(70)" />
          <line class="technical-reference-line" :x1="plotLeft" :x2="width - plotRight" :y1="rsiY(30)" :y2="rsiY(30)" />
          <text class="technical-reference-label" :x="width - plotRight + 6" :y="rsiY(70) + 3">70</text>
          <text class="technical-reference-label" :x="width - plotRight + 6" :y="rsiY(30) + 3">30</text>
          <path class="technical-line technical-rsi" :d="rsiPath" />
        </g>

        <g v-if="visibility.macd" aria-hidden="true">
          <line class="technical-reference-line" :x1="plotLeft" :x2="width - plotRight" :y1="macdY(0)" :y2="macdY(0)" />
          <rect v-for="bar in macdBars" :key="`macd-${bar.date}`" :class="['technical-macd-bar', bar.positive ? 'technical-up-fill' : 'technical-down-fill']" :x="bar.x" :y="bar.y" :width="candleWidth" :height="bar.height" rx="1" />
          <path class="technical-line technical-macd" :d="macdPath" />
          <path class="technical-line technical-signal" :d="signalPath" />
        </g>

        <line v-if="bars.length > 0" class="technical-selected-line" :x1="selectedX" :x2="selectedX" :y1="panes.price.top" :y2="panes.macd.top + panes.macd.height" />
      </svg>
    </div>

    <label class="technical-scrubber">
      <span>拖曳選日期：{{ currentBar?.date }}</span>
      <input v-model.number="selectedIndex" type="range" min="0" :max="maxIndex" :disabled="maxIndex <= 0" :aria-label="`${series.symbol} 日期選擇`">
    </label>

    <div v-if="currentBar" class="technical-ohlc" aria-label="選取日期行情">
      <div><span>開</span><strong>{{ formatPrice(currentBar.open) }}</strong></div>
      <div><span>高</span><strong>{{ formatPrice(currentBar.high) }}</strong></div>
      <div><span>低</span><strong>{{ formatPrice(currentBar.low) }}</strong></div>
      <div><span>收</span><strong>{{ formatPrice(currentBar.close) }}</strong></div>
      <div><span>量</span><strong>{{ formatVolume(currentBar.volume) }}</strong></div>
      <div><span>RSI</span><strong>{{ formatIndicator(selectedIndicatorValues.rsi) }}</strong></div>
    </div>

    <div class="technical-legend" aria-label="圖表圖例">
      <span v-if="visibility.ma5"><i class="legend-ma5" aria-hidden="true"></i>MA5</span>
      <span v-if="visibility.ma20"><i class="legend-ma20" aria-hidden="true"></i>MA20</span>
      <span v-if="visibility.ma60"><i class="legend-ma60" aria-hidden="true"></i>MA60</span>
      <span v-if="visibility.bollinger"><i class="legend-bollinger" aria-hidden="true"></i>布林通道</span>
      <span v-if="visibility.rsi"><i class="legend-rsi" aria-hidden="true"></i>RSI</span>
      <span v-if="visibility.macd"><i class="legend-macd" aria-hidden="true"></i>MACD</span>
    </div>
    <p class="technical-chart-source">資料日期 {{ series.dataDate || '未提供' }}・來源 {{ series.source }}</p>
  </section>
  <p v-else class="technical-chart-empty">目前沒有可顯示的歷史資料；可以換一個標的或稍後再試。</p>
</template>

<style scoped>
.technical-chart {
  display: grid;
  gap: 14px;
  margin-top: 16px;
  padding: 22px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
}

.technical-chart-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; }
.technical-label { margin: 0 0 4px; color: var(--quiet); font-size: 10px; }
.technical-chart-head h2 { margin: 0; color: var(--foreground, var(--ink)); font-size: 20px; }
.technical-chart-head h2 span { font-family: var(--mono); }
.technical-chart-latest { display: grid; gap: 2px; text-align: right; }
.technical-chart-latest strong { color: var(--foreground, var(--ink)); font-family: var(--mono); font-size: 21px; }
.technical-chart-latest span { color: var(--quiet); font-family: var(--mono); font-size: 10px; }
.technical-chart-frame { overflow-x: auto; border-top: 1px solid var(--line-light); border-bottom: 1px solid var(--line-light); }
.technical-chart-svg { display: block; width: 100%; min-width: 760px; height: auto; overflow: visible; }
.technical-grid { stroke: var(--line-light); stroke-width: 1; vector-effect: non-scaling-stroke; }
.technical-axis-label,
.technical-pane-label,
.technical-reference-label { fill: var(--quiet); font-family: var(--mono); font-size: 10px; }
.technical-pane-label { fill: var(--muted); font-size: 9px; }
.technical-reference-label { font-size: 9px; }
.technical-candle-wick { stroke-width: 1.3; vector-effect: non-scaling-stroke; }
.technical-candle-body { stroke-width: 1; vector-effect: non-scaling-stroke; }
.technical-up { stroke: var(--terracotta); fill: var(--terracotta); }
.technical-down { stroke: var(--leaf); fill: var(--leaf); }
.technical-line { fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.technical-ma5 { stroke: var(--terracotta); }
.technical-ma20 { stroke: var(--sky); }
.technical-ma60 { stroke: var(--leaf); }
.technical-bollinger { fill: none; stroke: var(--muted); stroke-width: 1.2; stroke-dasharray: 4 3; vector-effect: non-scaling-stroke; }
.technical-bollinger-middle { stroke-dasharray: none; opacity: 0.7; }
.technical-volume-bar,
.technical-macd-bar { opacity: 0.55; }
.technical-up-fill { fill: var(--terracotta); }
.technical-down-fill { fill: var(--leaf); }
.technical-reference-line { stroke: var(--line); stroke-dasharray: 4 4; stroke-width: 1; vector-effect: non-scaling-stroke; }
.technical-rsi { stroke: var(--terracotta); }
.technical-macd { stroke: var(--sky); }
.technical-signal { stroke: var(--terracotta); }
.technical-selected-line { stroke: var(--ink); stroke-dasharray: 2 3; stroke-width: 1; vector-effect: non-scaling-stroke; }
.technical-scrubber { display: grid; gap: 7px; color: var(--muted); font-size: 11px; }
.technical-scrubber input { width: 100%; min-height: 44px; accent-color: var(--green); cursor: pointer; }
.technical-ohlc { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }
.technical-ohlc div { display: grid; gap: 3px; min-width: 0; padding: 9px 10px; border: 1px solid var(--line-light); border-radius: 6px; background: var(--paper); }
.technical-ohlc span { color: var(--quiet); font-size: 9px; }
.technical-ohlc strong { overflow: hidden; color: var(--foreground, var(--ink)); font-family: var(--mono); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.technical-legend { display: flex; flex-wrap: wrap; gap: 8px 14px; color: var(--muted); font-family: var(--mono); font-size: 10px; }
.technical-legend span { display: inline-flex; align-items: center; gap: 6px; }
.technical-legend i { display: inline-block; width: 10px; height: 3px; border-radius: 999px; }
.legend-ma5 { background: var(--terracotta); }
.legend-ma20 { background: var(--sky); }
.legend-ma60 { background: var(--leaf); }
.legend-bollinger { border-top: 1px dashed var(--muted); }
.legend-rsi { background: var(--terracotta); }
.legend-macd { background: var(--sky); }
.technical-chart-source,
.technical-chart-empty { margin: 0; color: var(--quiet); font-size: 10px; }
.technical-chart-empty { padding: 26px 0; }

@media (max-width: 720px) {
  .technical-chart { padding: 18px; }
  .technical-chart-head { display: grid; gap: 10px; }
  .technical-chart-latest { justify-items: start; text-align: left; }
  .technical-ohlc { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
