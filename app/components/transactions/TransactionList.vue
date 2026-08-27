<script setup lang="ts">
import type { Currency, TransactionRecord } from '../../utils/portfolio'

defineProps<{
  transactions: TransactionRecord[]
  deletingId: string | null
  editable: boolean
}>()

const emit = defineEmits<{
  edit: [transaction: TransactionRecord]
  delete: [transaction: TransactionRecord]
}>()

function formatMoney(value: number, currency: Currency): string {
  return `${currency === 'TWD' ? 'NT$' : 'US$'} ${Math.round(value).toLocaleString('en-US')}`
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
</script>

<template>
  <div v-if="transactions.length > 0" class="transaction-list">
    <div v-for="transaction in transactions" :key="transaction.id" class="transaction-row">
      <div class="transaction-copy">
        <strong>{{ transaction.side === 'buy' ? '買入' : '賣出' }} · {{ transaction.symbol }}</strong>
        <span>{{ transaction.market === 'TW' ? '台股' : '美股' }} · {{ formatQuantity(transaction.quantity) }} 股 · {{ formatMoney(transaction.price, transaction.currency) }}</span>
      </div>
      <div class="transaction-actions">
        <time :datetime="transaction.occurredAt">{{ formatDate(transaction.occurredAt) }}</time>
        <template v-if="editable">
          <button class="transaction-edit-button" type="button" @click="emit('edit', transaction)">編輯</button>
          <span class="transaction-danger-zone">Danger Zone</span>
          <button class="transaction-delete-button" type="button" :disabled="deletingId === transaction.id" @click="emit('delete', transaction)">
            {{ deletingId === transaction.id ? '刪除中…' : '刪除' }}
          </button>
        </template>
      </div>
    </div>
  </div>
</template>
