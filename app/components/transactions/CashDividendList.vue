<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import type { CashDividend, Currency } from '../../utils/portfolio'

const props = defineProps<{
  dividends: CashDividend[]
  processingId: string | null
  editable: boolean
}>()

const emit = defineEmits<{
  edit: [dividend: CashDividend]
  void: [dividend: CashDividend]
  restore: [dividend: CashDividend]
}>()

type DividendFilter = 'all' | 'active' | 'voided'

const statusFilter = shallowRef<DividendFilter>('all')

const currentDividends = computed(() =>
  props.dividends.filter((dividend) => dividend.status !== 'superseded'),
)

const visibleDividends = computed(() => statusFilter.value === 'all'
  ? currentDividends.value
  : currentDividends.value.filter((dividend) => statusFilter.value === 'voided'
    ? dividend.status === 'voided'
    : dividend.status !== 'voided'))

const activeCount = computed(() => currentDividends.value.filter((dividend) => dividend.status !== 'voided').length)
const voidedCount = computed(() => currentDividends.value.filter((dividend) => dividend.status === 'voided').length)

const historyByGroup = computed(() => {
  const histories = new Map<string, CashDividend[]>()
  for (const dividend of props.dividends) {
    const groupId = dividend.transactionGroupId ?? dividend.id
    const history = histories.get(groupId) ?? []
    history.push(dividend)
    histories.set(groupId, history)
  }
  return histories
})

function dividendGroupId(dividend: CashDividend): string {
  return dividend.transactionGroupId ?? dividend.id
}

function dividendHistory(dividend: CashDividend): CashDividend[] {
  return (historyByGroup.value.get(dividendGroupId(dividend)) ?? [])
    .filter((item) => item.id !== dividend.id)
    .sort((left, right) => (right.version ?? 1) - (left.version ?? 1))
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

function statusLabel(dividend: CashDividend): string {
  if (dividend.status === 'voided') return '已作廢'
  if (dividend.status === 'superseded') return '已由新版取代'
  return '有效'
}
</script>

<template>
  <div v-if="currentDividends.length > 0" class="cash-dividend-list">
    <div class="transaction-filter" role="group" aria-label="現金股利狀態篩選">
      <button type="button" :class="{ 'transaction-filter-active': statusFilter === 'all' }" :aria-pressed="statusFilter === 'all'" @click="statusFilter = 'all'">全部 {{ currentDividends.length }}</button>
      <button type="button" :class="{ 'transaction-filter-active': statusFilter === 'active' }" :aria-pressed="statusFilter === 'active'" @click="statusFilter = 'active'">有效 {{ activeCount }}</button>
      <button type="button" :class="{ 'transaction-filter-active': statusFilter === 'voided' }" :aria-pressed="statusFilter === 'voided'" @click="statusFilter = 'voided'">已作廢 {{ voidedCount }}</button>
    </div>
    <p v-if="visibleDividends.length === 0" class="transaction-empty-copy">這個篩選目前沒有現金股利。</p>
    <article
      v-for="dividend in visibleDividends"
      :key="dividend.id"
      class="transaction-row"
      :class="{ 'transaction-row-voided': dividend.status === 'voided' }"
    >
      <div class="transaction-copy">
        <strong>
          現金股利 · {{ dividend.symbol }}
          <span v-if="dividend.status === 'voided'" class="transaction-status">已作廢</span>
        </strong>
        <span>{{ dividend.market === 'TW' ? '台股' : '美股' }} · 實際入帳 {{ formatMoney(dividend.amount, dividend.currency) }} · 第 {{ dividend.version ?? 1 }} 版</span>
        <span>這筆金額只增加現金，不改變持股股數。</span>
      </div>
      <div class="transaction-actions">
        <time :datetime="dividend.occurredAt">{{ formatDate(dividend.occurredAt) }}</time>
        <template v-if="editable && dividend.status !== 'voided'">
          <button class="transaction-edit-button" type="button" @click="emit('edit', dividend)">編輯</button>
          <span class="transaction-danger-zone">Danger Zone</span>
          <button class="transaction-delete-button" type="button" :disabled="processingId === dividend.id" @click="emit('void', dividend)">
            {{ processingId === dividend.id ? '作廢中…' : '作廢' }}
          </button>
        </template>
        <button v-else-if="editable" class="transaction-edit-button" type="button" :disabled="processingId === dividend.id" @click="emit('restore', dividend)">
          {{ processingId === dividend.id ? '恢復中…' : '恢復有效' }}
        </button>
      </div>
      <details v-if="dividendHistory(dividend).length > 0" class="transaction-history">
        <summary>看看這筆股利的變更紀錄（{{ dividendHistory(dividend).length }}）</summary>
        <div class="transaction-history-list">
          <div v-for="version in dividendHistory(dividend)" :key="version.id" class="transaction-history-item">
            <span>第 {{ version.version ?? 1 }} 版 · {{ statusLabel(version) }}</span>
            <time :datetime="version.createdAt">{{ formatDate(version.createdAt) }}</time>
          </div>
        </div>
      </details>
    </article>
  </div>
  <p v-else class="transaction-empty-copy">還沒有現金股利；有實際入帳時再記就好。</p>
</template>
