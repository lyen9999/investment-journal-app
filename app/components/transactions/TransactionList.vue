<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import type { Currency, TransactionRecord } from '../../utils/portfolio'

const props = defineProps<{
  transactions: TransactionRecord[]
  processingId: string | null
  editable: boolean
}>()

const emit = defineEmits<{
  edit: [transaction: TransactionRecord]
  void: [transaction: TransactionRecord]
  restore: [transaction: TransactionRecord]
}>()

type TransactionFilter = 'all' | 'active' | 'voided'

const statusFilter = shallowRef<TransactionFilter>('all')

const currentTransactions = computed(() =>
  props.transactions.filter((transaction) => transaction.status !== 'superseded'),
)

const visibleTransactions = computed(() => statusFilter.value === 'all'
  ? currentTransactions.value
  : currentTransactions.value.filter((transaction) => statusFilter.value === 'voided'
    ? transaction.status === 'voided'
    : transaction.status !== 'voided'))

const activeCount = computed(() => currentTransactions.value.filter((transaction) => transaction.status !== 'voided').length)
const voidedCount = computed(() => currentTransactions.value.filter((transaction) => transaction.status === 'voided').length)

const historyByGroup = computed(() => {
  const histories = new Map<string, TransactionRecord[]>()
  for (const transaction of props.transactions) {
    const groupId = transaction.transactionGroupId ?? transaction.id
    const history = histories.get(groupId) ?? []
    history.push(transaction)
    histories.set(groupId, history)
  }
  return histories
})

function transactionGroupId(transaction: TransactionRecord): string {
  return transaction.transactionGroupId ?? transaction.id
}

function transactionHistory(transaction: TransactionRecord): TransactionRecord[] {
  return (historyByGroup.value.get(transactionGroupId(transaction)) ?? [])
    .filter((item) => item.id !== transaction.id)
    .sort((left, right) => (right.version ?? 1) - (left.version ?? 1))
}

function formatMoney(value: number, currency: Currency): string {
  return `${currency === 'TWD' ? 'NT$' : 'US$'} ${Math.round(value).toLocaleString('en-US')}`
}

function formatCost(value: number | undefined, currency: Currency): string {
  return `${currency === 'TWD' ? 'NT$' : 'US$'} ${(value ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatQuantity(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 4 })
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('zh-TW', {
    dateStyle: 'short',
    timeStyle: 'short',
    hour12: false,
    timeZone: 'Asia/Taipei',
  }).format(new Date(value))
}

function statusLabel(transaction: TransactionRecord): string {
  if (transaction.status === 'voided') return '已作廢'
  if (transaction.status === 'superseded') return '已由新版取代'
  return '有效'
}
</script>

<template>
  <div v-if="currentTransactions.length > 0" class="transaction-list">
    <div class="transaction-filter" role="group" aria-label="交易狀態篩選">
      <button type="button" :class="{ 'transaction-filter-active': statusFilter === 'all' }" :aria-pressed="statusFilter === 'all'" @click="statusFilter = 'all'">全部 {{ currentTransactions.length }}</button>
      <button type="button" :class="{ 'transaction-filter-active': statusFilter === 'active' }" :aria-pressed="statusFilter === 'active'" @click="statusFilter = 'active'">有效 {{ activeCount }}</button>
      <button type="button" :class="{ 'transaction-filter-active': statusFilter === 'voided' }" :aria-pressed="statusFilter === 'voided'" @click="statusFilter = 'voided'">已作廢 {{ voidedCount }}</button>
    </div>
    <p v-if="visibleTransactions.length === 0" class="transaction-empty-copy">這個篩選目前沒有交易。</p>
    <article
      v-for="transaction in visibleTransactions"
      :key="transaction.id"
      class="transaction-row"
      :class="{ 'transaction-row-voided': transaction.status === 'voided' }"
    >
      <div class="transaction-copy">
        <strong>
          {{ transaction.side === 'buy' ? '買入' : '賣出' }} · {{ transaction.symbol }}
          <span v-if="transaction.status === 'voided'" class="transaction-status">已作廢</span>
        </strong>
        <span>{{ transaction.market === 'TW' ? '台股' : '美股' }} · {{ formatQuantity(transaction.quantity) }} 股 · {{ formatMoney(transaction.price, transaction.currency) }} · 第 {{ transaction.version ?? 1 }} 版</span>
        <span>手續費 {{ formatCost(transaction.fee, transaction.currency) }} · 交易稅 {{ formatCost(transaction.tax, transaction.currency) }}</span>
      </div>
      <div class="transaction-actions">
        <time :datetime="transaction.occurredAt">{{ formatDate(transaction.occurredAt) }}</time>
        <template v-if="editable && transaction.status !== 'voided'">
          <button class="transaction-edit-button" type="button" @click="emit('edit', transaction)">編輯</button>
          <span class="transaction-danger-zone">Danger Zone</span>
          <button class="transaction-delete-button" type="button" :disabled="processingId === transaction.id" @click="emit('void', transaction)">
            {{ processingId === transaction.id ? '作廢中…' : '作廢' }}
          </button>
        </template>
        <button v-else-if="editable" class="transaction-edit-button" type="button" :disabled="processingId === transaction.id" @click="emit('restore', transaction)">
          {{ processingId === transaction.id ? '恢復中…' : '恢復有效' }}
        </button>
      </div>
      <details v-if="transactionHistory(transaction).length > 0" class="transaction-history">
        <summary>看看這筆交易的變更紀錄（{{ transactionHistory(transaction).length }}）</summary>
        <div class="transaction-history-list">
          <div v-for="version in transactionHistory(transaction)" :key="version.id" class="transaction-history-item">
            <span>第 {{ version.version ?? 1 }} 版 · {{ statusLabel(version) }}</span>
            <time :datetime="version.createdAt">{{ formatDate(version.createdAt) }}</time>
          </div>
        </div>
      </details>
    </article>
  </div>
</template>
