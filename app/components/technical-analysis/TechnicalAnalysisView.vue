<script setup lang="ts">
import { computed, reactive, shallowRef } from 'vue'
import TechnicalAnalysisChart from './TechnicalAnalysisChart.vue'
import TechnicalAnalysisSearch, { type TechnicalSymbolOption } from './TechnicalAnalysisSearch.vue'
import TechnicalComparisonChart from './TechnicalComparisonChart.vue'
import { useTechnicalAnalysis } from '../../composables/useTechnicalAnalysis'
import type {
  TechnicalIndicatorVisibility,
  TechnicalMarket,
  TechnicalRange,
  TechnicalSymbol,
  TechnicalTimeframe,
} from '../../utils/technical-analysis'

const suggestions: TechnicalSymbolOption[] = [
  { market: 'TW', symbol: '2330', key: 'TW:2330', name: '台積電' },
  { market: 'TW', symbol: '0050', key: 'TW:0050', name: '元大台灣 50' },
  { market: 'TW', symbol: '2317', key: 'TW:2317', name: '鴻海' },
  { market: 'US', symbol: 'VOO', key: 'US:VOO', name: 'Vanguard S&P 500' },
  { market: 'US', symbol: 'SPY', key: 'US:SPY', name: 'SPDR S&P 500' },
  { market: 'US', symbol: 'QQQ', key: 'US:QQQ', name: 'Nasdaq 100 ETF' },
]

const timeframeOptions: Array<{ value: TechnicalTimeframe; label: string }> = [
  { value: 'day', label: '日線' },
  { value: 'week', label: '週線' },
  { value: 'month', label: '月線' },
]
const rangeOptions: Array<{ value: TechnicalRange; label: string }> = [
  { value: '6mo', label: '近 6 個月' },
  { value: '1y', label: '近 1 年' },
  { value: '3y', label: '近 3 年' },
  { value: '5y', label: '近 5 年' },
]
const indicatorOptions: Array<{ key: keyof TechnicalIndicatorVisibility; label: string }> = [
  { key: 'ma5', label: 'MA5' },
  { key: 'ma20', label: 'MA20' },
  { key: 'ma60', label: 'MA60' },
  { key: 'bollinger', label: '布林通道' },
  { key: 'rsi', label: 'RSI' },
  { key: 'macd', label: 'MACD' },
  { key: 'volume', label: '成交量' },
]

const visibility = reactive<TechnicalIndicatorVisibility>({
  ma5: true,
  ma20: true,
  ma60: true,
  bollinger: true,
  rsi: true,
  macd: true,
  volume: true,
})
const interactionMessage = shallowRef('')
const {
  selectedSymbols,
  chartSeries,
  range,
  timeframe,
  loading,
  error,
  fetchedAt,
  hasDemoData,
  hasLiveData,
  addSymbol,
  removeSymbol,
  setRange,
  setTimeframe,
  reload,
} = useTechnicalAnalysis()

const primarySeries = computed(() => chartSeries.value[0] ?? null)
const sourceSummary = computed(() => [...new Set(chartSeries.value.map((item) => `${item.symbol}・${item.source}・${item.dataDate || '未提供'}`))])
const fetchedLabel = computed(() => {
  if (!fetchedAt.value) return '尚未更新'
  const date = new Date(fetchedAt.value)
  return Number.isNaN(date.getTime())
    ? '尚未更新'
    : new Intl.DateTimeFormat('zh-TW', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
})
const statusMessage = computed(() => {
  if (loading.value) return '正在載入歷史資料…'
  if (error.value) return error.value
  if (hasDemoData.value && hasLiveData.value) return '部分標的目前使用示範資料；每個圖表下方都會標示來源。'
  if (hasDemoData.value) return '目前顯示示範資料（非即時行情）；連線可用時會優先更新為歷史資料。'
  return '歷史資料已載入；技術指標只整理價格與成交量，不代表買賣建議。'
})

function handleAdd(symbol: TechnicalSymbol): void {
  if (addSymbol(symbol)) {
    interactionMessage.value = `${symbol.symbol} 已加入比較。`
    return
  }
  interactionMessage.value = selectedSymbols.value.some((item) => item.key === symbol.key)
    ? `${symbol.symbol} 已在比較清單裡。`
    : '最多同時比較 3 個標的。'
}

function handleRemove(key: string): void {
  removeSymbol(key)
  interactionMessage.value = ''
}

function toggleIndicator(key: keyof TechnicalIndicatorVisibility): void {
  visibility[key] = !visibility[key]
}

function handleRange(nextRange: TechnicalRange): void {
  setRange(nextRange)
}

function handleTimeframe(nextTimeframe: TechnicalTimeframe): void {
  setTimeframe(nextTimeframe)
}

function handleReload(): void {
  interactionMessage.value = ''
  void reload()
}
</script>

<template>
  <section class="technical-page" aria-labelledby="technical-page-title">
    <header class="technical-page-intro">
      <div>
        <p class="technical-page-kicker">價格的另一種讀法</p>
        <h2 id="technical-page-title">技術分析</h2>
        <p>把價格、成交量和常見指標放在同一張圖裡，先觀察，再決定要不要記下一個想法。</p>
      </div>
      <span class="technical-page-mark" aria-hidden="true">TA</span>
    </header>

    <TechnicalAnalysisSearch
      :selected="selectedSymbols"
      :suggestions="suggestions"
      :loading="loading"
      @add="handleAdd"
      @remove="handleRemove"
    />

    <section class="technical-controls" aria-label="技術分析設定">
      <div class="technical-control-group">
        <span class="technical-control-label">K 線週期</span>
        <div class="technical-control-buttons" role="radiogroup" aria-label="K 線週期">
          <label v-for="option in timeframeOptions" :key="option.value" class="technical-choice">
            <input
              class="technical-choice-input"
              type="radio"
              name="technical-timeframe"
              :value="option.value"
              :checked="timeframe === option.value"
              @change="handleTimeframe(option.value)"
            >
            <span
              class="technical-control-button"
              :class="{ 'technical-control-button-active': timeframe === option.value }"
            >{{ option.label }}</span>
          </label>
        </div>
      </div>
      <div class="technical-control-group">
        <span class="technical-control-label">資料期間</span>
        <div class="technical-control-buttons" role="radiogroup" aria-label="資料期間">
          <label v-for="option in rangeOptions" :key="option.value" class="technical-choice">
            <input
              class="technical-choice-input"
              type="radio"
              name="technical-range"
              :value="option.value"
              :checked="range === option.value"
              :disabled="loading"
              @change="handleRange(option.value)"
            >
            <span
              class="technical-control-button"
              :class="{ 'technical-control-button-active': range === option.value }"
            >{{ option.label }}</span>
          </label>
        </div>
      </div>
      <button class="technical-refresh-button" type="button" :disabled="loading" @click="handleReload">
        {{ loading ? '更新中…' : '重新載入' }}
      </button>
    </section>

    <section class="technical-indicators" aria-label="顯示指標">
      <span class="technical-control-label">顯示</span>
      <div class="technical-indicator-buttons">
        <button
          v-for="option in indicatorOptions"
          :key="option.key"
          class="technical-indicator-button"
          :class="{ 'technical-indicator-button-active': visibility[option.key] }"
          type="button"
          :aria-pressed="visibility[option.key]"
          @click="toggleIndicator(option.key)"
        >{{ option.label }}</button>
      </div>
    </section>

    <div class="technical-status" :class="{ 'technical-status-demo': hasDemoData, 'technical-status-error': Boolean(error) }" role="status" aria-live="polite">
      <span class="technical-status-dot" aria-hidden="true"></span>
      <span>{{ statusMessage }}</span>
      <span class="technical-status-time">查詢時間 {{ fetchedLabel }}</span>
    </div>
    <p v-if="interactionMessage" class="technical-interaction-message" role="status">{{ interactionMessage }}</p>

    <TechnicalAnalysisChart :series="primarySeries" :timeframe="timeframe" :visibility="visibility" />
    <TechnicalComparisonChart v-if="chartSeries.length > 1" :series="chartSeries" />

    <section class="technical-sources" aria-labelledby="technical-sources-title">
      <div>
        <p class="technical-label">資料透明</p>
        <h3 id="technical-sources-title">每一筆圖表都有來源</h3>
      </div>
      <ul v-if="sourceSummary.length > 0">
        <li v-for="source in sourceSummary" :key="source">{{ source }}</li>
      </ul>
      <p v-else>選擇標的後，這裡會顯示資料日期與來源。</p>
      <p class="technical-disclaimer">技術指標是依歷史 OHLCV 資料計算的觀察工具，不等於投資建議，也不會替你判斷風險。</p>
    </section>
  </section>
</template>

<style scoped>
.technical-page {
  display: grid;
  width: min(100%, 980px);
  gap: 16px;
  margin: 0 auto;
  padding: 26px 0 36px;
}

.technical-page-intro {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  padding: 4px 2px 8px;
}

.technical-page-kicker,
.technical-label,
.technical-control-label {
  margin: 0 0 5px;
  color: var(--quiet);
  font-size: 10px;
}

.technical-page-intro h2 { margin: 0; color: var(--foreground, var(--ink)); font-family: var(--serif); font-size: 28px; }
.technical-page-intro p:last-child { max-width: 60ch; margin: 9px 0 0; color: var(--muted); font-size: 12px; line-height: 1.75; }
.technical-page-mark { display: grid; width: 58px; height: 58px; place-items: center; border: 1px solid var(--sky); border-radius: 50%; color: var(--sky); font-family: var(--mono); font-size: 12px; letter-spacing: 0.08em; }

.technical-controls,
.technical-indicators,
.technical-status,
.technical-sources {
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
}

.technical-controls { display: flex; flex-wrap: wrap; align-items: end; gap: 16px 22px; padding: 16px 18px; }
.technical-control-group { display: grid; gap: 5px; }
.technical-control-buttons,
.technical-indicator-buttons { display: flex; flex-wrap: wrap; gap: 6px; }
.technical-choice { position: relative; display: inline-flex; }
.technical-choice-input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.technical-control-button,
.technical-indicator-button,
.technical-refresh-button {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  justify-content: center;
  padding: 0 12px;
  border: 1px solid var(--line-light);
  border-radius: 7px;
  background: var(--paper);
  color: var(--muted);
  font: inherit;
  font-family: var(--mono);
  font-size: 10px;
  cursor: pointer;
}

.technical-choice-input:focus-visible + .technical-control-button,
.technical-control-button:hover,
.technical-indicator-button:hover,
.technical-refresh-button:hover { border-color: var(--sky); color: var(--foreground, var(--ink)); }
.technical-control-button-active,
.technical-indicator-button-active { border-color: var(--sky); background: var(--sky-soft); color: var(--sky); font-weight: 700; }
.technical-choice-input:disabled + .technical-control-button,
.technical-refresh-button:disabled { cursor: not-allowed; opacity: 0.5; }
.technical-refresh-button { margin-left: auto; border-color: var(--ink); background: var(--ink); color: var(--card); font-family: inherit; font-weight: 700; }

.technical-indicators { display: flex; align-items: center; gap: 12px; padding: 12px 18px; }
.technical-indicators .technical-control-label { margin: 0; white-space: nowrap; }
.technical-indicator-button { padding-inline: 10px; }
.technical-status { display: flex; align-items: center; gap: 8px; padding: 12px 15px; color: var(--muted); font-size: 11px; }
.technical-status-dot { width: 7px; height: 7px; flex: 0 0 7px; border-radius: 50%; background: var(--green); }
.technical-status-demo .technical-status-dot { background: var(--sun); }
.technical-status-error { color: var(--terracotta); }
.technical-status-error .technical-status-dot { background: var(--terracotta); }
.technical-status-time { margin-left: auto; color: var(--quiet); font-family: var(--mono); font-size: 9px; }
.technical-interaction-message { margin: -5px 0 0; color: var(--green); font-size: 10px; }

.technical-sources { display: grid; gap: 9px; padding: 18px; }
.technical-sources h3 { margin: 0; color: var(--foreground, var(--ink)); font-size: 15px; }
.technical-sources ul { display: grid; gap: 5px; margin: 0; padding-left: 17px; color: var(--muted); font-family: var(--mono); font-size: 10px; }
.technical-sources > p { margin: 0; color: var(--quiet); font-size: 10px; }
.technical-disclaimer { padding-top: 9px; border-top: 1px solid var(--line-light); line-height: 1.6; }

button:focus-visible,
input:focus-visible,
select:focus-visible { outline: 2px solid var(--sky); outline-offset: 2px; }

@media (max-width: 720px) {
  .technical-page { padding: 18px 0 28px; }
  .technical-page-intro { padding-inline: 2px; }
  .technical-page-intro h2 { font-size: 25px; }
  .technical-page-mark { width: 48px; height: 48px; }
  .technical-controls { align-items: stretch; flex-direction: column; gap: 13px; }
  .technical-control-buttons,
  .technical-indicator-buttons {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 2px;
    scrollbar-width: none;
    /* 這排選項在窄螢幕會左右滑；原生捲軸被隱藏，改用左右淡出＋陰影提示還能往哪滑，
       捲到底時該側的陰影會自動消失，內容沒超出寬度時兩側都不會出現。
       用 background 簡寫每層自帶 position/size/repeat/attachment，
       position 不能寫在 background-image 裡（那樣整個值會直接判定失效）。 */
    background:
      linear-gradient(to right, var(--card) 30%, rgba(0, 0, 0, 0)) left / 24px 100% no-repeat local,
      linear-gradient(to left, var(--card) 30%, rgba(0, 0, 0, 0)) right / 24px 100% no-repeat local,
      radial-gradient(farthest-side at 0% 50%, rgba(0, 0, 0, 0.16), rgba(0, 0, 0, 0)) left / 10px 100% no-repeat scroll,
      radial-gradient(farthest-side at 100% 50%, rgba(0, 0, 0, 0.16), rgba(0, 0, 0, 0)) right / 10px 100% no-repeat scroll;
  }
  .technical-control-buttons::-webkit-scrollbar,
  .technical-indicator-buttons::-webkit-scrollbar { display: none; }
  .technical-choice { flex: 0 0 auto; }
  .technical-refresh-button { width: 100%; margin-left: 0; }
  .technical-indicators { align-items: flex-start; flex-direction: column; gap: 8px; }
  .technical-indicator-buttons { width: calc(100% + 2px); }
  .technical-indicator-button { flex: 0 0 auto; }
  .technical-status { align-items: flex-start; flex-wrap: wrap; }
  .technical-status-time { width: 100%; margin-left: 15px; }
}
</style>
