<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import type { CashDividend, CashDividendDraft } from '../../utils/portfolio'

const props = withDefaults(defineProps<{
  dividend: CashDividend | null
  saving: boolean
  error: string
  minimumDate?: string | null
}>(), {
  dividend: null,
  saving: false,
  error: '',
  minimumDate: null,
})

const emit = defineEmits<{
  save: [draft: CashDividendDraft]
  cancel: []
}>()

const form = reactive({
  market: 'TW' as CashDividendDraft['market'],
  symbol: '',
  amount: '',
  occurredAt: taipeiDateTimeInput(new Date().toISOString()),
})

const currency = computed(() => form.market === 'TW' ? 'TWD' : 'USD')
const minimumOccurredAt = computed(() => props.minimumDate ? `${props.minimumDate}T00:00` : undefined)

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

function resetForm(dividend: CashDividend | null): void {
  form.market = dividend?.market ?? 'TW'
  form.symbol = dividend?.symbol ?? ''
  form.amount = dividend ? String(dividend.amount) : ''
  form.occurredAt = taipeiDateTimeInput(dividend?.occurredAt ?? new Date().toISOString())
}

function submit(): void {
  emit('save', {
    market: form.market,
    symbol: form.symbol,
    amount: Number(form.amount),
    occurredAt: new Date(`${form.occurredAt}:00+08:00`).toISOString(),
  })
}

watch(() => props.dividend, resetForm, { immediate: true })
</script>

<template>
  <form class="trade-form cash-dividend-form" @submit.prevent="submit">
    <div class="trade-field">
      <label for="cash-dividend-market">市場</label>
      <select id="cash-dividend-market" v-model="form.market">
        <option value="TW">台股</option>
        <option value="US">美股</option>
      </select>
    </div>
    <div class="trade-field">
      <label for="cash-dividend-symbol">哪一檔股票／ETF？</label>
      <input id="cash-dividend-symbol" v-model="form.symbol" type="text" placeholder="例如 0050 或 VOO" autocomplete="off" required>
    </div>
    <div class="trade-field">
      <label for="cash-dividend-amount">實際收到的現金股利（{{ currency }}）</label>
      <input id="cash-dividend-amount" v-model="form.amount" type="number" min="0.01" step="0.01" inputmode="decimal" required>
    </div>
    <div class="trade-field">
      <label for="cash-dividend-occurred-at">什麼時候入帳？</label>
      <input id="cash-dividend-occurred-at" v-model="form.occurredAt" type="datetime-local" :min="minimumOccurredAt" required>
    </div>
    <p class="trade-form-note">請輸入實際入帳總額；不自動推估每股股利、稅額或券商規則。</p>
    <p v-if="props.error" class="form-message form-message-error" role="alert">{{ props.error }}</p>
    <div class="trade-form-actions">
      <button class="portfolio-button trade-submit" :class="props.dividend ? 'cur-edit' : 'cur-add'" type="submit" :disabled="props.saving">
        {{ props.saving ? '儲存中…' : props.dividend ? '更新這筆股利' : '記下這筆股利' }}
      </button>
      <button v-if="props.dividend" class="journal-cancel-button" type="button" :disabled="props.saving" @click="emit('cancel')">取消修改</button>
    </div>
  </form>
</template>
