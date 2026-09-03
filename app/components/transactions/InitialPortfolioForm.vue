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
    <p>{{ props.editing ? '修正最早一筆交易前的資產；保存後，系統會用新的起算資產重新計算有效交易。' : '填寫最早一筆交易前的資產，之後所有交易都會從這裡重新計算。' }}</p>
    <div class="initial-cash-fields">
      <div class="trade-field"><label for="initial-twd">起始台幣現金</label><input id="initial-twd" v-model="form.twd" type="number" min="0" step="0.01" placeholder="例如 500000"></div>
      <div class="trade-field"><label for="initial-usd">起始美元現金</label><input id="initial-usd" v-model="form.usd" type="number" min="0" step="0.01" placeholder="例如 1000"></div>
    </div>
    <div class="initial-holdings-head"><strong>起始持股（選填）</strong><button class="transaction-edit-button" type="button" @click="addHolding">新增持股</button></div>
    <div v-for="(holding, index) in form.holdings" :key="holding.id" class="initial-holding-row">
      <select v-model="holding.market" :aria-label="`第 ${index + 1} 筆起始持股市場`"><option value="TW">台股</option><option value="US">美股</option></select>
      <input v-model="holding.symbol" type="text" placeholder="代號" required>
      <input v-model="holding.quantity" type="number" min="0.0001" step="0.0001" placeholder="股數" required>
      <input v-model="holding.averageCost" type="number" min="0.01" step="0.01" placeholder="平均成本" required>
      <button class="transaction-delete-button" type="button" @click="removeHolding(index)">移除</button>
    </div>
    <p v-if="error" class="form-message form-message-error" role="alert">{{ error }}</p>
    <div class="trade-form-actions">
      <button class="portfolio-button trade-submit" type="submit" :disabled="saving">{{ saving ? '保存中…' : props.editing ? '保存起算資產' : '確認起始資產' }}</button>
      <button v-if="props.editing" class="journal-cancel-button" type="button" :disabled="saving" @click="emit('cancel')">取消</button>
    </div>
  </form>
</template>
