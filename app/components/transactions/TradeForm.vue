<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import type { TradeDraft, TransactionRecord } from '../../utils/portfolio'

const props = withDefaults(defineProps<{
  transaction: TransactionRecord | null
  saving: boolean
  error: string
}>(), {
  transaction: null,
  saving: false,
  error: '',
})

const emit = defineEmits<{
  save: [draft: TradeDraft]
  cancel: []
}>()

const form = reactive({
  side: 'buy' as TradeDraft['side'],
  market: 'TW' as TradeDraft['market'],
  symbol: '',
  quantity: '',
  price: '',
  occurredAt: taipeiDateTimeInput(new Date().toISOString()),
})

const currency = computed(() => form.market === 'TW' ? 'TWD' : 'USD')

function taipeiDateTimeInput(value: string): string {
  const values = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value))
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    values.find((item) => item.type === type)?.value ?? ''

  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
}

function resetForm(transaction: TransactionRecord | null): void {
  form.side = transaction?.side ?? 'buy'
  form.market = transaction?.market ?? 'TW'
  form.symbol = transaction?.symbol ?? ''
  form.quantity = transaction ? String(transaction.quantity) : ''
  form.price = transaction ? String(transaction.price) : ''
  form.occurredAt = taipeiDateTimeInput(transaction?.occurredAt ?? new Date().toISOString())
}

function submit(): void {
  emit('save', {
    side: form.side,
    market: form.market,
    symbol: form.symbol,
    quantity: Number(form.quantity),
    price: Number(form.price),
    occurredAt: new Date(`${form.occurredAt}:00+08:00`).toISOString(),
  })
}

watch(() => props.transaction, resetForm, { immediate: true })
</script>

<template>
  <form class="trade-form" @submit.prevent="submit">
    <div class="trade-field">
      <label for="trade-side">買進還是賣出？</label>
      <select id="trade-side" v-model="form.side">
        <option value="buy">買入</option>
        <option value="sell">賣出</option>
      </select>
    </div>
    <div class="trade-field">
      <label for="trade-market">市場</label>
      <select id="trade-market" v-model="form.market">
        <option value="TW">台股</option>
        <option value="US">美股</option>
      </select>
    </div>
    <div class="trade-field">
      <label for="trade-symbol">哪一檔股票／ETF？</label>
      <input id="trade-symbol" v-model="form.symbol" type="text" placeholder="例如 2330 或 VOO" autocomplete="off" required>
    </div>
    <div class="trade-field">
      <label for="trade-quantity">股數</label>
      <input id="trade-quantity" v-model="form.quantity" type="number" min="0.0001" step="0.0001" required>
    </div>
    <div class="trade-field">
      <label for="trade-price">成交價（{{ currency }}）</label>
      <input id="trade-price" v-model="form.price" type="number" min="0.01" step="0.01" required>
    </div>
    <div class="trade-field">
      <label for="trade-occurred-at">什麼時候交易？</label>
      <input id="trade-occurred-at" v-model="form.occurredAt" type="datetime-local" required>
    </div>
    <p v-if="props.error" class="form-message form-message-error" role="alert">{{ props.error }}</p>
    <div class="trade-form-actions">
      <button class="portfolio-button trade-submit" type="submit" :disabled="props.saving">
        {{ props.saving ? '儲存中…' : props.transaction ? '更新這筆交易' : '記下這筆交易' }}
      </button>
      <button v-if="props.transaction" class="journal-cancel-button" type="button" :disabled="props.saving" @click="emit('cancel')">取消修改</button>
    </div>
  </form>
</template>
