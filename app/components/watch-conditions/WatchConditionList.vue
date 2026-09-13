<script setup lang="ts">
import { describeWatchCondition } from '../../utils/watch-conditions'
import type { WatchCondition } from '../../utils/watch-conditions'

const props = defineProps<{
  conditions: WatchCondition[]
  prices: Record<string, number>
  quoteUpdatedAt: string
  editable: boolean
  updatingId: string | null
}>()

const emit = defineEmits<{
  'mark-viewed': [condition: WatchCondition]
  'toggle-enabled': [condition: WatchCondition]
}>()

function conditionKey(condition: WatchCondition): string {
  return `${condition.market}:${condition.symbol}`
}

function formatPrice(value: number, market: WatchCondition['market']): string {
  const prefix = market === 'TW' ? 'NT$' : 'US$'
  return `${prefix} ${value.toLocaleString('en-US', { maximumFractionDigits: 4 })}`
}

function formatDate(value: string): string {
  return value.replaceAll('-', '.')
}

function formatDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('zh-TW', {
    dateStyle: 'short',
    timeStyle: 'short',
    hour12: false,
    timeZone: 'Asia/Taipei',
  }).format(date)
}

function targetLabel(condition: WatchCondition): string {
  return condition.targetType === 'holding' ? '持有中' : '觀察中'
}

function stateLabel(condition: WatchCondition): string {
  if (!condition.enabled) return '已停用'
  if (condition.evaluationState === 'undetermined') return '尚未判定'
  if (condition.evaluationState === 'attention') {
    return condition.viewedAt ? '需要留意・已看過' : '需要留意・還沒看'
  }
  if (condition.lifecycleState === 'ended') {
    return condition.frequency === 'once' ? '單次已完成' : '已結束'
  }
  return '尚未觸發'
}

function stateClass(condition: WatchCondition): string {
  if (!condition.enabled) return 'watch-state-disabled'
  if (condition.evaluationState === 'undetermined') return 'watch-state-undetermined'
  if (condition.evaluationState === 'attention') return 'watch-state-attention'
  if (condition.lifecycleState === 'ended') return 'watch-state-ended'
  return 'watch-state-normal'
}

function currentPrice(condition: WatchCondition): number | undefined {
  return props.prices[conditionKey(condition)]
}

function conditionDescription(condition: WatchCondition): string {
  const price = currentPrice(condition)
  const currentLabel = price === undefined
    ? '目前還沒有可用價格'
    : `目前可用價格 ${formatPrice(price, condition.market)}`
  if (condition.evaluationState === 'undetermined') {
    return `目前資料不足或已過期，先不判定；${currentLabel}。`
  }
  if (condition.evaluationState === 'attention') {
    return `${describeWatchCondition(condition)} ${currentLabel}。`
  }
  if (condition.lifecycleState === 'ended') {
    return `這次留意已結束；${currentLabel}。`
  }
  return `${describeWatchCondition(condition)} ${currentLabel}。`
}

function dataLabel(condition: WatchCondition): string {
  return condition.lastDataDate
    ? `判定資料 ${formatDate(condition.lastDataDate)}`
    : '還沒有每日收盤判定'
}
</script>

<template>
  <div v-if="props.conditions.length > 0" class="watch-list">
    <article v-for="condition in props.conditions" :key="condition.id" class="watch-card">
      <div class="watch-card-head">
        <div class="watch-card-title">
          <span class="watch-dot" :class="stateClass(condition)" aria-hidden="true"></span>
          <div>
            <strong>{{ targetLabel(condition) }} · {{ condition.symbol }}</strong>
            <span>{{ condition.market === 'TW' ? '台股' : '美股' }} · {{ condition.rules.length > 1 ? '複合條件' : '留意條件' }}</span>
          </div>
        </div>
        <span class="watch-state" :class="stateClass(condition)">{{ stateLabel(condition) }}</span>
      </div>
      <p class="watch-description">{{ conditionDescription(condition) }}</p>
      <div class="watch-meta">
        <span>{{ dataLabel(condition) }}</span>
        <span v-if="condition.lastValue !== null">最近一次判定數值 {{ condition.lastValue.toLocaleString('en-US', { maximumFractionDigits: 4 }) }}</span>
        <span v-if="props.quoteUpdatedAt">行情更新於 {{ formatDateTime(props.quoteUpdatedAt) }}</span>
      </div>
      <div v-if="props.editable" class="watch-actions">
        <button
          v-if="condition.evaluationState === 'attention' && condition.enabled && !condition.viewedAt"
          class="watch-view-button"
          type="button"
          :disabled="props.updatingId === condition.id"
          @click="emit('mark-viewed', condition)"
        >
          標記為已查看
        </button>
        <button
          class="watch-toggle-button"
          type="button"
          :disabled="props.updatingId === condition.id"
          @click="emit('toggle-enabled', condition)"
        >
          {{ props.updatingId === condition.id ? '更新中…' : condition.enabled ? '暫停條件' : '重新開啟' }}
        </button>
      </div>
    </article>
  </div>
  <p v-else class="watch-empty-copy">還沒有需要留意的條件；可以先記下一組價格、漲跌幅或技術指標，之後每天回來看看。</p>
</template>

<style scoped>
.watch-list {
  display: grid;
  margin-top: 21px;
  border-top: 1px solid var(--line-light);
}

.watch-card {
  padding: 14px 0;
  border-bottom: 1px solid var(--line-light);
}

.watch-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.watch-card-title {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
}

.watch-card-title strong,
.watch-card-title span {
  display: block;
}

.watch-card-title strong {
  font-size: 11px;
  font-weight: 650;
}

.watch-card-title div span {
  margin-top: 3px;
  color: var(--quiet);
  font-family: var(--mono);
  font-size: 9px;
}

.watch-dot {
  width: 8px;
  height: 8px;
  flex: 0 0 8px;
  margin-top: 5px;
  border-radius: 50%;
  background: var(--leaf);
}

.watch-dot.watch-state-attention { background: var(--sun); }
.watch-dot.watch-state-ended { background: var(--quiet); }
.watch-dot.watch-state-undetermined { background: var(--line); }
.watch-dot.watch-state-disabled { background: var(--line); }

.watch-state {
  flex: 0 0 auto;
  color: var(--leaf);
  font-family: var(--mono);
  font-size: 9px;
  text-align: right;
  white-space: nowrap;
}

.watch-state-attention { color: var(--terracotta); }
.watch-state-ended,
.watch-state-undetermined,
.watch-state-disabled { color: var(--quiet); }

.watch-description {
  margin: 7px 0 0 17px;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.6;
}

.watch-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 12px;
  margin: 7px 0 0 17px;
  color: var(--quiet);
  font-family: var(--mono);
  font-size: 9px;
}

.watch-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 11px 0 0 17px;
}

.watch-view-button,
.watch-toggle-button {
  min-height: 32px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 10px;
  cursor: pointer;
}

.watch-view-button {
  border-color: var(--terracotta);
  color: var(--terracotta);
}

.watch-view-button:hover,
.watch-toggle-button:hover {
  border-color: var(--terracotta);
  color: var(--terracotta);
}

.watch-view-button:disabled,
.watch-toggle-button:disabled {
  cursor: not-allowed;
  opacity: .55;
}

.watch-empty-copy {
  margin: 22px 0 0;
  color: var(--muted);
  font-family: var(--serif);
  font-size: 15px;
}

@media (max-width: 520px) {
  .watch-card-head { align-items: flex-start; flex-direction: column; gap: 6px; }
  .watch-state { margin-left: 17px; text-align: left; }
}
</style>
