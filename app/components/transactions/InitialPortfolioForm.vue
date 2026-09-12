<script setup lang="ts">
import { reactive, watch } from 'vue'
import type { Holding, PortfolioState } from '../../utils/portfolio'

const props = withDefaults(defineProps<{
  saving: boolean
  error: string
  initialState?: PortfolioState | null
  initialDate?: string | null
  editing?: boolean
}>(), {
  initialState: null,
  initialDate: null,
  editing: false,
})

const emit = defineEmits<{
  save: [state: PortfolioState, initialDate: string]
  cancel: []
}>()

const form = reactive({
  initialDate: todayInTaipei(),
  twd: '',
  usd: '',
  holdings: [] as Array<{
    id: number
    market: Holding['market']
    symbol: string
    quantity: string
    averageCost: string
  }>,
})

let nextHoldingId = 0

function todayInTaipei(): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Taipei',
  }).format(new Date())
}

function resetForm(state: PortfolioState | null, initialDate: string | null): void {
  form.initialDate = initialDate ?? todayInTaipei()
  form.twd = state ? String(state.cash.TWD) : ''
  form.usd = state ? String(state.cash.USD) : ''
  form.holdings = state
    ? state.holdings.map((holding) => ({
        id: nextHoldingId++,
        market: holding.market,
        symbol: holding.symbol,
        quantity: String(holding.quantity),
        averageCost: String(holding.averageCost),
      }))
    : []
}

function addHolding(): void {
  form.holdings.push({ id: nextHoldingId++, market: 'TW', symbol: '', quantity: '', averageCost: '' })
}

function removeHolding(index: number): void {
  form.holdings.splice(index, 1)
}

function submit(): void {
  emit('save', {
    cash: { TWD: Number(form.twd || 0), USD: Number(form.usd || 0) },
    holdings: form.holdings.map((holding) => ({
      market: holding.market,
      symbol: holding.symbol,
      quantity: Number(holding.quantity),
      averageCost: Number(holding.averageCost),
      currency: holding.market === 'TW' ? 'TWD' : 'USD',
    })),
  }, form.initialDate)
}

watch(
  [() => props.initialState, () => props.initialDate, () => props.editing],
  () => resetForm(props.initialState, props.initialDate),
  { immediate: true },
)
</script>

<template>
  <form class="initial-portfolio-form" @submit.prevent="submit">
    <p>{{ props.editing ? '要修正起算資產嗎？儲存後，系統會依新的日期與狀態重新算有效交易。' : '輸入你現在持有的股票／ETF、數量、平均成本與現金，作為投資組合的起算資產。' }}</p>
    <div class="initial-portfolio-notice" role="note">
      <strong>這是起算資產，不代表完整交易歷史。</strong>
      <span>系統只記錄你從這個日期開始知道的持有狀態，不會自動補出過去交易。</span>
    </div>
    <div class="trade-field initial-date-field">
      <label for="initial-date">起算日期</label>
      <input id="initial-date" v-model="form.initialDate" type="date" :max="todayInTaipei()" required aria-describedby="initial-date-note">
      <span id="initial-date-note" class="trade-form-note">這一天及之後的交易才會納入投資組合重算。</span>
    </div>
    <div class="initial-cash-fields">
      <div class="trade-field"><label for="initial-twd">一開始有多少台幣現金？</label><input id="initial-twd" v-model="form.twd" type="number" min="0" step="0.01" placeholder="例如 500000"></div>
      <div class="trade-field"><label for="initial-usd">一開始有多少美元現金？</label><input id="initial-usd" v-model="form.usd" type="number" min="0" step="0.01" placeholder="例如 1000"></div>
    </div>
    <div class="initial-holdings-head"><strong>目前持有的股票／ETF（可不填）</strong><button class="transaction-edit-button cur-add" type="button" @click="addHolding">加一檔持股</button></div>
    <div v-for="(holding, index) in form.holdings" :key="holding.id" class="initial-holding-row">
      <select v-model="holding.market" :aria-label="`第 ${index + 1} 筆目前持股市場`"><option value="TW">台股</option><option value="US">美股</option></select>
      <input v-model="holding.symbol" type="text" placeholder="股票／ETF 代號" :aria-label="`第 ${index + 1} 筆目前持有的股票／ETF 代號`" required>
      <input v-model="holding.quantity" type="number" min="0.0001" step="0.0001" placeholder="持有數量" :aria-label="`第 ${index + 1} 筆目前持有數量`" required>
      <input v-model="holding.averageCost" type="number" min="0.01" step="0.01" placeholder="平均成本" :aria-label="`第 ${index + 1} 筆目前持股平均成本`" required>
      <button class="transaction-delete-button" type="button" :aria-label="`移除第 ${index + 1} 筆目前持股`" @click="removeHolding(index)">移除這檔</button>
    </div>
    <p v-if="error" class="form-message form-message-error" role="alert">{{ error }}</p>
    <div class="trade-form-actions">
      <button class="portfolio-button trade-submit" :class="props.editing ? 'cur-edit' : 'cur-add'" type="submit" :disabled="saving">{{ saving ? '儲存中…' : props.editing ? '儲存起算資產' : '確認起算資產' }}</button>
      <button v-if="props.editing" class="journal-cancel-button" type="button" :disabled="saving" @click="emit('cancel')">取消</button>
    </div>
  </form>
</template>
