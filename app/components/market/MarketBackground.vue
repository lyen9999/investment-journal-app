<script setup lang="ts">
import { computed } from 'vue'
import type {
  MarketBackgroundData,
  MarketIndicator,
  MarketIndicatorKey,
} from '../../utils/market-background'

const props = defineProps<{
  data: MarketBackgroundData | null
  loading: boolean
  error: string
  staleIndicators: MarketIndicatorKey[]
}>()

const emit = defineEmits<{
  refresh: []
}>()

const indicatorDefinitions: Array<{
  key: MarketIndicatorKey
  label: string
  description: string
}> = [
  { key: 'taiwan', label: '台灣加權指數', description: '台股大盤每天收盤的位置。' },
  { key: 'sp500', label: 'S&P 500', description: '美國大型股市場每天收盤的位置。' },
  { key: 'vix', label: 'VIX', description: '觀察市場波動大小，不是買賣訊號。' },
  { key: 'nasdaq100', label: 'Nasdaq 100', description: '美國大型科技與成長股每天收盤的位置。' },
  { key: 'breadth', label: '台股 Breadth', description: '看今天台股上漲、下跌和平盤的家數。' },
  { key: 'sp500Breadth', label: 'S&P 500 Breadth', description: '看今天 S&P 500 成分股上漲、下跌和平盤的家數。' },
]

const indicators = computed<MarketIndicator[]>(() => indicatorDefinitions.map((definition) => {
  const indicator = props.data?.indicators[definition.key]
  return {
    ...definition,
    value: indicator?.value ?? null,
    change: indicator?.change ?? null,
    changePercent: indicator?.changePercent ?? null,
    dataDate: indicator?.dataDate ?? null,
    source: indicator?.source ?? null,
    status: indicator?.status ?? 'unavailable',
    breadth: indicator?.breadth ?? null,
  }
}))

function formatNumber(value: number | null): string {
  return value === null
    ? '—'
    : value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatSignedNumber(value: number | null): string {
  if (value === null) return '—'
  const sign = value >= 0 ? '+' : '−'
  return `${sign}${Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatCount(value: number | null): string {
  return value === null ? '—' : value.toLocaleString('en-US')
}

function formatSignedCount(value: number | null): string {
  if (value === null) return '—'
  const sign = value >= 0 ? '+' : '−'
  return `${sign}${Math.abs(value).toLocaleString('en-US')}`
}

function formatSignedPercent(value: number | null): string {
  if (value === null) return '—'
  const sign = value >= 0 ? '+' : '−'
  return `${sign}${(Math.abs(value) * 100).toFixed(2)}%`
}

function isBreadthIndicator(indicator: MarketIndicator): boolean {
  return indicator.key === 'breadth' || indicator.key === 'sp500Breadth'
}

function formatBreadthPercent(value: number, breadth: MarketIndicator['breadth']): string {
  if (!breadth) return '—'
  const total = breadth.advancing + breadth.declining + breadth.unchanged
  return total > 0 ? `${((value / total) * 100).toFixed(1)}%` : '—'
}

function formatDate(value: string | null): string {
  return value ? value.replaceAll('-', '.') : '尚未取得'
}
</script>

<template>
  <div class="market-background" :aria-busy="props.loading">
    <div class="market-toolbar">
      <p>每日收盤資料・台北日期 {{ props.data?.snapshotDate ? formatDate(props.data.snapshotDate) : '尚未取得' }}</p>
      <button class="market-refresh" type="button" :disabled="props.loading" @click="emit('refresh')">
        {{ props.loading ? '更新中…' : '更新市場資料' }}
      </button>
    </div>

    <p v-if="props.error" class="market-message market-message-error" role="alert">{{ props.error }}</p>
    <p v-else-if="props.staleIndicators.length > 0" class="market-message market-message-stale" role="status">
      有些市場資料日期比較早，先給你參考；不代表最新收盤資料。
    </p>
    <p v-if="props.data?.warning" class="market-message" role="status">{{ props.data.warning }}</p>
    <p v-if="props.data?.storageWarning" class="market-message" role="status">{{ props.data.storageWarning }}</p>

    <p v-if="props.loading && !props.data" class="market-empty" role="status">正在載入市場資料…</p>
    <p v-else-if="!props.data" class="market-empty" role="status">目前還沒有市場資料，請按「更新市場資料」再試一次。</p>

    <div v-else class="market-list">
      <article v-for="indicator in indicators" :key="indicator.key" class="market-row">
        <div class="market-name">
          <strong>{{ indicator.label }}</strong>
          <span v-if="indicator.status !== 'unavailable'">
            資料日期 {{ formatDate(indicator.dataDate) }} · {{ indicator.source }}
            <em v-if="indicator.status === 'stale' || props.staleIndicators.includes(indicator.key)" class="market-stale">· 日期比較早</em>
          </span>
          <span v-else>目前沒有可用的每日收盤資料</span>
          <small>{{ indicator.description }}</small>
        </div>
        <div class="market-value">
          <strong>
            {{ indicator.status !== 'unavailable' && indicator.key === 'vix' && indicator.value !== null
              ? `VIX ${formatNumber(indicator.value)}`
            : indicator.status !== 'unavailable' && isBreadthIndicator(indicator) && indicator.value !== null
              ? `淨 ${formatSignedCount(indicator.value)}`
              : formatNumber(indicator.value) }}
          </strong>
          <span v-if="indicator.status !== 'unavailable' && isBreadthIndicator(indicator) && indicator.breadth">
            上漲 {{ formatCount(indicator.breadth.advancing) }}（{{ formatBreadthPercent(indicator.breadth.advancing, indicator.breadth) }}） · 下跌 {{ formatCount(indicator.breadth.declining) }}（{{ formatBreadthPercent(indicator.breadth.declining, indicator.breadth) }}） · 平盤 {{ formatCount(indicator.breadth.unchanged) }}（{{ formatBreadthPercent(indicator.breadth.unchanged, indicator.breadth) }}）
          </span>
          <span v-if="indicator.status !== 'unavailable' && isBreadthIndicator(indicator) && indicator.change !== null">
            淨值較前一交易日 {{ formatSignedCount(indicator.change) }}
          </span>
          <span v-else-if="indicator.status !== 'unavailable' && isBreadthIndicator(indicator)">還沒有上一個交易日可以比較</span>
          <span v-else-if="indicator.status !== 'unavailable' && indicator.key !== 'vix' && !isBreadthIndicator(indicator) && indicator.change !== null">
            漲跌 {{ formatSignedNumber(indicator.change) }} · {{ formatSignedPercent(indicator.changePercent) }}
          </span>
          <span v-else-if="indicator.status !== 'unavailable' && indicator.key === 'vix' && indicator.change !== null">
            變化 {{ formatSignedNumber(indicator.change) }}
          </span>
          <span v-else-if="indicator.status !== 'unavailable'">還沒有上一個交易日可以比較</span>
          <span v-else>—</span>
        </div>
      </article>
    </div>

    <p class="market-note">VIX 只用來看看市場有多波動；這裡不把指標合成分數，也不替你做買賣判斷。</p>
  </div>
</template>

<style scoped>
.market-background {
  margin-top: 21px;
}

.market-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}

.market-toolbar p,
.market-message,
.market-empty,
.market-note {
  margin: 0;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.6;
}

.market-toolbar p {
  color: var(--quiet);
  font-family: var(--mono);
  font-size: 9px;
}

.market-refresh {
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: transparent;
  color: var(--ink);
  cursor: var(--cur-refresh, pointer);
  font: inherit;
  font-size: 10px;
}

.market-refresh:hover:not(:disabled),
.market-refresh:focus-visible {
  border-color: var(--terracotta);
  color: var(--terracotta);
}

.market-refresh:focus-visible {
  outline: 2px solid var(--terracotta-soft);
  outline-offset: 2px;
}

.market-refresh:disabled {
  cursor: wait;
  opacity: 0.55;
}

.market-message {
  margin-top: 12px;
}

.market-message-error {
  color: var(--terracotta);
}

.market-message-stale,
.market-stale {
  color: var(--terracotta);
  font-style: normal;
}

.market-list {
  display: grid;
  margin-top: 16px;
  border-top: 1px solid var(--line-light);
}

.market-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 14px 0;
  border-bottom: 1px solid var(--line-light);
}

.market-name,
.market-value {
  display: grid;
  gap: 3px;
}

.market-name strong {
  font-size: 11px;
  font-weight: 650;
}

.market-name span,
.market-name small,
.market-value span {
  color: var(--quiet);
  font-family: var(--mono);
  font-size: 9px;
}

.market-name small {
  font-family: inherit;
  font-size: 10px;
}

.market-value {
  text-align: right;
}

.market-value strong {
  font-family: var(--mono);
  font-size: 11px;
  font-weight: 500;
}

.market-value span {
  color: var(--sky);
}

.market-empty {
  margin-top: 18px;
}

.market-note {
  margin-top: 14px;
}

@media (max-width: 520px) {
  .market-toolbar {
    align-items: flex-start;
  }

  .market-row {
    grid-template-columns: minmax(0, 1fr);
  }

  .market-value {
    text-align: left;
  }
}
</style>
