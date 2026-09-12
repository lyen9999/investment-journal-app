<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import type { CorporateEvent, Currency } from '../../utils/portfolio'

const props = defineProps<{
  events: CorporateEvent[]
  processingId: string | null
  editable: boolean
}>()

const emit = defineEmits<{
  edit: [event: CorporateEvent]
  void: [event: CorporateEvent]
  restore: [event: CorporateEvent]
}>()

type EventFilter = 'all' | 'active' | 'voided'
const statusFilter = shallowRef<EventFilter>('all')

const currentEvents = computed(() => props.events.filter((event) => event.status !== 'superseded'))
const visibleEvents = computed(() => statusFilter.value === 'all'
  ? currentEvents.value
  : currentEvents.value.filter((event) => statusFilter.value === 'voided'
    ? event.status === 'voided'
    : event.status !== 'voided'))
const activeCount = computed(() => currentEvents.value.filter((event) => event.status !== 'voided').length)
const voidedCount = computed(() => currentEvents.value.filter((event) => event.status === 'voided').length)

const historyByGroup = computed(() => {
  const histories = new Map<string, CorporateEvent[]>()
  for (const event of props.events) {
    const groupId = event.transactionGroupId ?? event.id
    const history = histories.get(groupId) ?? []
    history.push(event)
    histories.set(groupId, history)
  }
  return histories
})

function eventGroupId(event: CorporateEvent): string {
  return event.transactionGroupId ?? event.id
}

function eventHistory(event: CorporateEvent): CorporateEvent[] {
  return (historyByGroup.value.get(eventGroupId(event)) ?? [])
    .filter((item) => item.id !== event.id)
    .sort((left, right) => (right.version ?? 1) - (left.version ?? 1))
}

function eventLabel(eventType: CorporateEvent['eventType']): string {
  return eventType === 'stock_dividend' ? '股票股利'
    : eventType === 'split' ? '拆股'
      : eventType === 'reverse_split' ? '合併'
        : '除權息'
}

function ratioLabel(event: CorporateEvent): string {
  if (event.eventType === 'split' || event.eventType === 'reverse_split') {
    return `${event.shareRatio.toLocaleString('en-US', { maximumFractionDigits: 6 })} 倍`
  }
  return `新增 ${(event.shareRatio * 100).toLocaleString('en-US', { maximumFractionDigits: 4 })}%`
}

function formatMoney(value: number, currency: Currency): string {
  return `${currency === 'TWD' ? 'NT$' : 'US$'} ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('zh-TW', {
    dateStyle: 'short',
    timeStyle: 'short',
    hour12: false,
    timeZone: 'Asia/Taipei',
  }).format(new Date(value))
}

function statusLabel(event: CorporateEvent): string {
  if (event.status === 'voided') return '已作廢'
  if (event.status === 'superseded') return '已由新版取代'
  return '有效'
}
</script>

<template>
  <div v-if="currentEvents.length > 0" class="transaction-list corporate-event-list">
    <div class="transaction-filter" role="group" aria-label="企業事件狀態篩選">
      <button type="button" :class="{ 'transaction-filter-active': statusFilter === 'all' }" :aria-pressed="statusFilter === 'all'" @click="statusFilter = 'all'">全部 {{ currentEvents.length }}</button>
      <button type="button" :class="{ 'transaction-filter-active': statusFilter === 'active' }" :aria-pressed="statusFilter === 'active'" @click="statusFilter = 'active'">有效 {{ activeCount }}</button>
      <button type="button" :class="{ 'transaction-filter-active': statusFilter === 'voided' }" :aria-pressed="statusFilter === 'voided'" @click="statusFilter = 'voided'">已作廢 {{ voidedCount }}</button>
    </div>
    <p v-if="visibleEvents.length === 0" class="transaction-empty-copy">這個篩選目前沒有企業事件。</p>
    <article
      v-for="event in visibleEvents"
      :key="event.id"
      class="transaction-row"
      :class="{ 'transaction-row-voided': event.status === 'voided' }"
    >
      <div class="transaction-copy">
        <strong>
          {{ eventLabel(event.eventType) }} · {{ event.symbol }}
          <span v-if="event.status === 'voided'" class="transaction-status">已作廢</span>
        </strong>
        <span>{{ event.market === 'TW' ? '台股' : '美股' }} · {{ ratioLabel(event) }}<template v-if="event.cashAmount > 0"> · 現金 {{ formatMoney(event.cashAmount, event.currency) }}</template> · 第 {{ event.version ?? 1 }} 版</span>
        <span>生效後由系統重算持股、現金與後續交易成本。</span>
      </div>
      <div class="transaction-actions">
        <time :datetime="event.effectiveAt">生效 {{ formatDate(event.effectiveAt) }}</time>
        <template v-if="editable && event.status !== 'voided'">
          <button class="transaction-edit-button" type="button" @click="emit('edit', event)">編輯</button>
          <span class="transaction-danger-zone">Danger Zone</span>
          <button class="transaction-delete-button" type="button" :disabled="processingId === event.id" @click="emit('void', event)">
            {{ processingId === event.id ? '作廢中…' : '作廢' }}
          </button>
        </template>
        <button v-else-if="editable" class="transaction-edit-button" type="button" :disabled="processingId === event.id" @click="emit('restore', event)">
          {{ processingId === event.id ? '恢復中…' : '恢復有效' }}
        </button>
      </div>
      <details v-if="eventHistory(event).length > 0" class="transaction-history">
        <summary>看看這筆企業事件的變更紀錄（{{ eventHistory(event).length }}）</summary>
        <div class="transaction-history-list">
          <div v-for="version in eventHistory(event)" :key="version.id" class="transaction-history-item">
            <span>第 {{ version.version ?? 1 }} 版 · {{ statusLabel(version) }}</span>
            <time :datetime="version.createdAt">{{ formatDate(version.createdAt) }}</time>
          </div>
        </div>
      </details>
    </article>
  </div>
  <p v-else class="transaction-empty-copy">還沒有企業事件；發生股票股利、拆股／合併或除權息時再記就好。</p>
</template>
