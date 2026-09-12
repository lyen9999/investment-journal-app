<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import type { CorporateEvent, CorporateEventDraft } from '../../utils/portfolio'

const props = withDefaults(defineProps<{
  event: CorporateEvent | null
  saving: boolean
  error: string
  minimumDate?: string | null
}>(), {
  event: null,
  saving: false,
  error: '',
  minimumDate: null,
})

const emit = defineEmits<{
  save: [draft: CorporateEventDraft]
  cancel: []
}>()

const form = reactive({
  eventType: 'stock_dividend' as CorporateEventDraft['eventType'],
  market: 'TW' as CorporateEventDraft['market'],
  symbol: '',
  shareRatio: '',
  cashAmount: '',
  effectiveAt: taipeiDateTimeInput(new Date().toISOString()),
})

const currency = computed(() => form.market === 'TW' ? 'TWD' : 'USD')
const minimumEffectiveAt = computed(() => props.minimumDate ? `${props.minimumDate}T00:00` : undefined)
const shareRatioLabel = computed(() => {
  if (form.eventType === 'split') return '拆股倍率（新股／原股）'
  if (form.eventType === 'reverse_split') return '合併倍率（新股／原股）'
  return '新增股數比例（每 1 股）'
})
const shareRatioHint = computed(() => {
  if (form.eventType === 'split') return '例如 2 代表 1 股變 2 股。'
  if (form.eventType === 'reverse_split') return '例如 0.5 代表 2 股合併成 1 股。'
  return '例如 0.1 代表每 10 股增加 1 股。'
})
const shareRatioRequired = computed(() => form.eventType !== 'ex_right_ex_dividend')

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

function resetForm(event: CorporateEvent | null): void {
  form.eventType = event?.eventType ?? 'stock_dividend'
  form.market = event?.market ?? 'TW'
  form.symbol = event?.symbol ?? ''
  form.shareRatio = event ? String(event.shareRatio) : ''
  form.cashAmount = event && event.cashAmount > 0 ? String(event.cashAmount) : ''
  form.effectiveAt = taipeiDateTimeInput(event?.effectiveAt ?? new Date().toISOString())
}

function submit(): void {
  emit('save', {
    eventType: form.eventType,
    market: form.market,
    symbol: form.symbol,
    shareRatio: Number(form.shareRatio || 0),
    cashAmount: Number(form.cashAmount || 0),
    effectiveAt: new Date(`${form.effectiveAt}:00+08:00`).toISOString(),
  })
}

watch(() => props.event, resetForm, { immediate: true })
</script>

<template>
  <form class="trade-form corporate-event-form" @submit.prevent="submit">
    <div class="trade-field">
      <label for="corporate-event-type">事件類型</label>
      <select id="corporate-event-type" v-model="form.eventType">
        <option value="stock_dividend">股票股利</option>
        <option value="split">拆股</option>
        <option value="reverse_split">合併</option>
        <option value="ex_right_ex_dividend">除權息</option>
      </select>
    </div>
    <div class="trade-field">
      <label for="corporate-event-market">市場</label>
      <select id="corporate-event-market" v-model="form.market">
        <option value="TW">台股</option>
        <option value="US">美股</option>
      </select>
    </div>
    <div class="trade-field">
      <label for="corporate-event-symbol">哪一檔股票／ETF？</label>
      <input id="corporate-event-symbol" v-model="form.symbol" type="text" placeholder="例如 0050 或 VOO" autocomplete="off" required>
    </div>
    <div class="trade-field">
      <label for="corporate-event-share-ratio">{{ shareRatioLabel }}</label>
      <input id="corporate-event-share-ratio" v-model="form.shareRatio" type="number" min="0" step="0.0001" inputmode="decimal" :required="shareRatioRequired">
      <small class="trade-form-note">{{ shareRatioHint }}</small>
    </div>
    <div v-if="form.eventType === 'ex_right_ex_dividend'" class="trade-field">
      <label for="corporate-event-cash-amount">除權息實際現金總額（{{ currency }}，可填 0）</label>
      <input id="corporate-event-cash-amount" v-model="form.cashAmount" type="number" min="0" step="0.01" inputmode="decimal">
    </div>
    <div class="trade-field">
      <label for="corporate-event-effective-at">什麼時候生效？</label>
      <input id="corporate-event-effective-at" v-model="form.effectiveAt" type="datetime-local" :min="minimumEffectiveAt" required>
    </div>
    <p class="trade-form-note">企業事件只影響生效時點之後的重算結果；現金金額請填實際入帳總額，不自動推估每股股利或稅額。</p>
    <p v-if="props.error" class="form-message form-message-error" role="alert">{{ props.error }}</p>
    <div class="trade-form-actions">
      <button class="portfolio-button trade-submit" type="submit" :disabled="props.saving">
        {{ props.saving ? '儲存中…' : props.event ? '更新這筆企業事件' : '記下這筆企業事件' }}
      </button>
      <button v-if="props.event" class="journal-cancel-button" type="button" :disabled="props.saving" @click="emit('cancel')">取消修改</button>
    </div>
  </form>
</template>
