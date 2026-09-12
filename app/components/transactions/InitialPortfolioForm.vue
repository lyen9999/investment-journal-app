<script setup lang="ts">
import { reactive, watch } from 'vue'
import type { Holding, PortfolioState } from '../../utils/portfolio'

const props = withDefaults(defineProps<{
  saving: boolean
  error: string
  initialState?: PortfolioState | null
  editing?: boolean
}>(), {
  initialState: null,
  editing: false,
})

const emit = defineEmits<{
  save: [state: PortfolioState]
  cancel: []
}>()

const form = reactive({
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

function resetForm(state: PortfolioState | null): void {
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
  })
}

watch(
  [() => props.initialState, () => props.editing],
  () => resetForm(props.initialState),
  { immediate: true },
)
</script>

<template>
  <form class="initial-portfolio-form" @submit.prevent="submit">
    <p>{{ props.editing ? '要修正最早一筆交易前的資產嗎？儲存後，系統會用新的起始資產重新算有效交易。' : '填寫最早一筆交易前的資產，之後的交易都會從這裡開始算。' }}</p>
    <div class="initial-cash-fields">
      <div class="trade-field"><label for="initial-twd">一開始有多少台幣現金？</label><input id="initial-twd" v-model="form.twd" type="number" min="0" step="0.01" placeholder="例如 500000"></div>
      <div class="trade-field"><label for="initial-usd">一開始有多少美元現金？</label><input id="initial-usd" v-model="form.usd" type="number" min="0" step="0.01" placeholder="例如 1000"></div>
    </div>
    <div class="initial-holdings-head"><strong>一開始就有的持股（可不填）</strong><button class="transaction-edit-button cur-add" type="button" @click="addHolding">加一檔持股</button></div>
    <div v-for="(holding, index) in form.holdings" :key="holding.id" class="initial-holding-row">
      <select v-model="holding.market" :aria-label="`第 ${index + 1} 筆起始持股市場`"><option value="TW">台股</option><option value="US">美股</option></select>
      <input v-model="holding.symbol" type="text" placeholder="股票代號" required>
      <input v-model="holding.quantity" type="number" min="0.0001" step="0.0001" placeholder="股數" required>
      <input v-model="holding.averageCost" type="number" min="0.01" step="0.01" placeholder="平均成本" required>
      <button class="transaction-delete-button" type="button" @click="removeHolding(index)">移除這檔</button>
    </div>
    <p v-if="error" class="form-message form-message-error" role="alert">{{ error }}</p>
    <div class="trade-form-actions">
      <button class="portfolio-button trade-submit" :class="props.editing ? 'cur-edit' : 'cur-add'" type="submit" :disabled="saving">{{ saving ? '儲存中…' : props.editing ? '儲存起始資產' : '確認起始資產' }}</button>
      <button v-if="props.editing" class="journal-cancel-button" type="button" :disabled="saving" @click="emit('cancel')">取消</button>
    </div>
  </form>
</template>
