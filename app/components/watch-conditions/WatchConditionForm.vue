<script setup lang="ts">
import { computed, reactive } from 'vue'
import type {
  WatchConditionDraft,
  WatchConditionType,
  WatchMarket,
  WatchTargetType,
} from '../../utils/watch-conditions'

const props = withDefaults(defineProps<{
  saving: boolean
  error: string
}>(), {
  saving: false,
  error: '',
})

const emit = defineEmits<{
  save: [draft: WatchConditionDraft]
  cancel: []
}>()

const form = reactive<{
  market: WatchMarket
  symbol: string
  targetType: WatchTargetType
  conditionType: WatchConditionType
  threshold: string
}>({
  market: 'TW',
  symbol: '',
  targetType: 'holding',
  conditionType: 'price_below',
  threshold: '',
})

const currencyLabel = computed(() => form.market === 'TW' ? 'TWD' : 'USD')

function submit(): void {
  emit('save', {
    market: form.market,
    symbol: form.symbol,
    targetType: form.targetType,
    conditionType: form.conditionType,
    threshold: Number(form.threshold),
  })
}
</script>

<template>
  <form class="watch-form" @submit.prevent="submit">
    <div class="watch-form-field">
      <label for="watch-market">市場</label>
      <select id="watch-market" v-model="form.market">
        <option value="TW">台股</option>
        <option value="US">美股</option>
      </select>
    </div>
    <div class="watch-form-field watch-form-symbol">
      <label for="watch-symbol">哪一檔股票／ETF？</label>
      <input id="watch-symbol" v-model="form.symbol" type="text" maxlength="20" placeholder="例如 2330 或 VOO" autocomplete="off" required>
    </div>
    <div class="watch-form-field">
      <label for="watch-target">這是持有還是觀察？</label>
      <select id="watch-target" v-model="form.targetType">
        <option value="holding">持有中</option>
        <option value="watching">觀察中</option>
      </select>
    </div>
    <div class="watch-form-field">
      <label for="watch-condition">想在什麼情況回來看？</label>
      <select id="watch-condition" v-model="form.conditionType">
        <option value="price_below">低於這個價格</option>
        <option value="price_above">高於這個價格</option>
      </select>
    </div>
    <div class="watch-form-field">
      <label for="watch-threshold">參考價格（{{ currencyLabel }}）</label>
      <input id="watch-threshold" v-model="form.threshold" type="number" min="0.0001" step="0.0001" placeholder="例如 1000" required>
    </div>
    <p class="watch-form-help">系統只用每日收盤價判定，不會因為你設定條件就替你做買賣決定。</p>
    <p v-if="props.error" class="watch-form-message" role="alert">{{ props.error }}</p>
    <div class="watch-form-actions">
      <button class="watch-form-submit" type="submit" :disabled="props.saving">
        {{ props.saving ? '儲存中…' : '記下這個條件' }}
      </button>
      <button class="watch-form-cancel" type="button" :disabled="props.saving" @click="emit('cancel')">取消</button>
    </div>
  </form>
</template>

<style scoped>
.watch-form {
  display: grid;
  grid-template-columns: 0.8fr 1.2fr 0.9fr 1.25fr 1fr;
  gap: 12px;
  margin: 20px 0 25px;
  padding: 16px;
  border: 1px solid var(--line-light);
  background: var(--card);
}

.watch-form-field {
  display: grid;
  gap: 5px;
}

.watch-form-field label {
  color: var(--muted);
  font-size: 10px;
}

.watch-form-field input,
.watch-form-field select {
  width: 100%;
  min-height: 36px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--paper);
  color: var(--ink);
  font: inherit;
  font-size: 11px;
}

.watch-form-field input:focus,
.watch-form-field select:focus {
  border-color: var(--terracotta);
  outline: 2px solid var(--terracotta-soft);
  outline-offset: 1px;
}

.watch-form-help,
.watch-form-message {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.6;
}

.watch-form-message { color: var(--terracotta); }

.watch-form-actions {
  display: flex;
  grid-column: 1 / -1;
  gap: 8px;
}

.watch-form-submit,
.watch-form-cancel {
  min-height: 34px;
  padding: 0 14px;
  border: 1px solid var(--terracotta);
  border-radius: 999px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 700;
}

.watch-form-submit {
  background: var(--terracotta);
  color: var(--card);
  cursor: var(--cur-add, pointer);
}

.watch-form-cancel {
  background: transparent;
  color: var(--terracotta);
}

.watch-form-submit:disabled,
.watch-form-cancel:disabled {
  cursor: not-allowed;
  opacity: .55;
}

@media (max-width: 780px) {
  .watch-form { grid-template-columns: 1fr 1fr; }
  .watch-form-symbol,
  .watch-form-help,
  .watch-form-message,
  .watch-form-actions { grid-column: 1 / -1; }
}

@media (max-width: 520px) {
  .watch-form { grid-template-columns: 1fr; }
  .watch-form-symbol,
  .watch-form-help,
  .watch-form-message,
  .watch-form-actions { grid-column: auto; }
}
</style>
