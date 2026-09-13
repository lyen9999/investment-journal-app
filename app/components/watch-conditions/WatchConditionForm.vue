<script setup lang="ts">
import { computed, reactive } from 'vue'
import {
  describeWatchCondition,
  normalizeWatchConditionDraft,
  type WatchComparator,
  type WatchConditionDraftInput,
  type WatchConnector,
  type WatchIndicator,
  type WatchMarket,
  type WatchRuleType,
  type WatchTargetType,
  type WatchTriggerMode,
  type WatchFrequency,
} from '../../utils/watch-conditions'

const props = withDefaults(defineProps<{
  saving: boolean
  error: string
}>(), {
  saving: false,
  error: '',
})

const emit = defineEmits<{
  save: [draft: WatchConditionDraftInput]
  cancel: []
}>()

interface FormRule {
  type: WatchRuleType
  comparator: WatchComparator
  indicator: WatchIndicator
  threshold: string
  connector: WatchConnector
}

const indicatorOptions: Array<{ value: WatchIndicator; label: string }> = [
  { value: 'rsi14', label: 'RSI14' },
  { value: 'macd', label: 'MACD' },
  { value: 'macd_signal', label: 'MACD Signal' },
  { value: 'ma20', label: 'MA20' },
  { value: 'ma60', label: 'MA60' },
  { value: 'bollinger_upper', label: '布林上軌' },
  { value: 'bollinger_lower', label: '布林下軌' },
  { value: 'volume', label: '成交量' },
]

const form = reactive<{
  market: WatchMarket
  symbol: string
  targetType: WatchTargetType
  triggerMode: WatchTriggerMode
  frequency: WatchFrequency
  rules: FormRule[]
}>({
  market: 'TW',
  symbol: '',
  targetType: 'holding',
  triggerMode: 'crossing',
  frequency: 'periodic',
  rules: [createRule()],
})

const currencyLabel = computed(() => form.market === 'TW' ? 'TWD' : 'USD')
const preview = computed(() => {
  try {
    return describeWatchCondition(normalizeWatchConditionDraft(toDraftInput()))
  } catch {
    return '填完條件後，這裡會顯示自然語言預覽。'
  }
})

function createRule(): FormRule {
  return {
    type: 'price',
    comparator: 'below',
    indicator: 'rsi14',
    threshold: '',
    connector: 'and',
  }
}

function addRule(): void {
  if (form.rules.length < 3) form.rules.push(createRule())
}

function removeRule(index: number): void {
  if (form.rules.length > 1) form.rules.splice(index, 1)
}

function toDraftInput(): WatchConditionDraftInput {
  return {
    market: form.market,
    symbol: form.symbol,
    targetType: form.targetType,
    triggerMode: form.triggerMode,
    frequency: form.frequency,
    rules: form.rules.map((rule) => ({
      type: rule.type,
      comparator: rule.comparator,
      indicator: rule.indicator,
      threshold: Number(rule.threshold),
      connector: rule.connector,
    })),
  }
}

function submit(): void {
  emit('save', toDraftInput())
}

function thresholdLabel(rule: FormRule): string {
  if (rule.type === 'percent_change') return '門檻（%）'
  if (rule.type === 'indicator') {
    if (rule.indicator === 'rsi14') return '門檻（0–100）'
    if (rule.indicator === 'volume') return '門檻（股數）'
    if (rule.indicator === 'macd' || rule.indicator === 'macd_signal') return '門檻（數值）'
  }
  return `門檻（${currencyLabel.value}）`
}

function thresholdStep(rule: FormRule): string {
  if (rule.type === 'percent_change' || rule.type === 'indicator' && rule.indicator === 'rsi14') return '0.1'
  if (rule.type === 'indicator' && rule.indicator === 'volume') return '1'
  return '0.0001'
}

function thresholdMin(rule: FormRule): string | undefined {
  if (rule.type === 'price') return '0.0001'
  if (rule.type === 'indicator' && rule.indicator === 'rsi14') return '0'
  if (rule.type === 'indicator' && rule.indicator === 'volume') return '0'
  if (rule.type === 'percent_change') return '-100'
  return undefined
}

function thresholdMax(rule: FormRule): string | undefined {
  if (rule.type === 'indicator' && rule.indicator === 'rsi14') return '100'
  if (rule.type === 'percent_change') return '100'
  return undefined
}
</script>

<template>
  <form class="watch-form" @submit.prevent="submit">
    <div class="watch-form-grid watch-form-base">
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
    </div>

    <fieldset class="watch-rules">
      <legend>想在什麼情況回來看？（最多 3 組）</legend>
      <div v-for="(rule, index) in form.rules" :key="index" class="watch-rule">
        <div v-if="index > 0" class="watch-rule-connector">
          <label :for="`watch-connector-${index}`">和上一組</label>
          <select :id="`watch-connector-${index}`" v-model="rule.connector">
            <option value="and">且（AND）</option>
            <option value="or">或（OR）</option>
          </select>
        </div>
        <div class="watch-rule-fields">
          <div class="watch-form-field">
            <label :for="`watch-type-${index}`">條件 {{ index + 1 }}</label>
            <select :id="`watch-type-${index}`" v-model="rule.type">
              <option value="price">價格</option>
              <option value="percent_change">漲跌幅（單日）</option>
              <option value="indicator">技術指標</option>
            </select>
          </div>
          <div v-if="rule.type === 'indicator'" class="watch-form-field">
            <label :for="`watch-indicator-${index}`">指標</label>
            <select :id="`watch-indicator-${index}`" v-model="rule.indicator">
              <option v-for="option in indicatorOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
            </select>
          </div>
          <div class="watch-form-field">
            <label :for="`watch-comparator-${index}`">方向</label>
            <select :id="`watch-comparator-${index}`" v-model="rule.comparator">
              <option value="below">低於</option>
              <option value="above">高於</option>
            </select>
          </div>
          <div class="watch-form-field">
            <label :for="`watch-threshold-${index}`">{{ thresholdLabel(rule) }}</label>
            <input
              :id="`watch-threshold-${index}`"
              v-model="rule.threshold"
              type="number"
              :min="thresholdMin(rule)"
              :max="thresholdMax(rule)"
              :step="thresholdStep(rule)"
              :placeholder="rule.type === 'percent_change' ? '例如 -3' : rule.type === 'indicator' ? '例如 70' : '例如 1000'"
              required
            >
          </div>
          <button v-if="form.rules.length > 1" class="watch-rule-remove" type="button" @click="removeRule(index)">移除</button>
        </div>
      </div>
      <button v-if="form.rules.length < 3" class="watch-add-rule" type="button" @click="addRule">＋再加一組條件</button>
    </fieldset>

    <div class="watch-form-options">
      <div class="watch-form-field">
        <label for="watch-trigger-mode">何時提醒？</label>
        <select id="watch-trigger-mode" v-model="form.triggerMode">
          <option value="crossing">剛穿越才提醒</option>
          <option value="currently_met">目前成立就提醒</option>
        </select>
      </div>
      <div class="watch-form-field">
        <label for="watch-frequency">留意方式</label>
        <select id="watch-frequency" v-model="form.frequency">
          <option value="once">單次留意</option>
          <option value="periodic">週期性留意（解除後再次穿越再提醒）</option>
        </select>
      </div>
    </div>

    <div class="watch-preview" aria-live="polite">
      <span class="watch-preview-label">預覽</span>
      <p>{{ preview }}</p>
    </div>
    <p class="watch-form-help">系統只用每日收盤資料判定；技術資料不足、行情過期或來源不可用時，會顯示「尚未判定」，不會用估算值補上。</p>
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
  gap: 14px;
  margin: 20px 0 25px;
  padding: 16px;
  border: 1px solid var(--line-light);
  background: var(--card);
}

.watch-form-grid,
.watch-form-options,
.watch-rule-fields {
  display: grid;
  gap: 10px;
}

.watch-form-base {
  grid-template-columns: .8fr 1.3fr .9fr;
}

.watch-form-options {
  grid-template-columns: 1fr 1fr;
}

.watch-form-field {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.watch-form-field label,
.watch-rule-connector label {
  color: var(--muted);
  font-size: 10px;
}

.watch-form-field input,
.watch-form-field select,
.watch-rule-connector select {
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
.watch-form-field select:focus,
.watch-rule-connector select:focus,
.watch-rule-remove:focus,
.watch-add-rule:focus,
.watch-form-submit:focus,
.watch-form-cancel:focus {
  border-color: var(--terracotta);
  outline: 2px solid var(--terracotta-soft);
  outline-offset: 1px;
}

.watch-rules {
  display: grid;
  gap: 11px;
  margin: 0;
  padding: 12px;
  border: 1px solid var(--line-light);
}

.watch-rules legend {
  padding: 0 5px;
  color: var(--muted);
  font-size: 10px;
}

.watch-rule {
  display: grid;
  gap: 8px;
  padding-bottom: 11px;
  border-bottom: 1px solid var(--line-light);
}

.watch-rule:last-of-type { padding-bottom: 0; border-bottom: 0; }

.watch-rule-connector {
  display: flex;
  align-items: center;
  gap: 7px;
}

.watch-rule-connector select { width: auto; min-height: 30px; }

.watch-rule-fields {
  grid-template-columns: 1.05fr 1fr 1fr auto;
  align-items: end;
}

.watch-rule-fields:has(.watch-form-field:nth-child(4)) {
  grid-template-columns: 1.05fr 1fr 1fr 1fr auto;
}

.watch-rule-remove,
.watch-add-rule {
  min-height: 32px;
  padding: 0 9px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 10px;
  cursor: pointer;
}

.watch-rule-remove { white-space: nowrap; }
.watch-add-rule { width: fit-content; color: var(--terracotta); border-color: var(--terracotta); }

.watch-preview {
  display: grid;
  gap: 4px;
  padding: 10px 12px;
  border-left: 3px solid var(--terracotta);
  background: var(--terracotta-soft);
}

.watch-preview-label {
  color: var(--terracotta);
  font-family: var(--mono);
  font-size: 9px;
  font-weight: 700;
}

.watch-preview p,
.watch-form-help,
.watch-form-message {
  margin: 0;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.6;
}

.watch-form-message { color: var(--terracotta); }

.watch-form-actions {
  display: flex;
  gap: 8px;
}

.watch-form-submit,
.watch-form-cancel {
  min-height: 36px;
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
  .watch-form-base,
  .watch-rule-fields { grid-template-columns: 1fr 1fr; }
  .watch-form-symbol { grid-column: 1 / -1; }
  .watch-rule-remove { grid-column: 1 / -1; width: fit-content; }
}

@media (max-width: 520px) {
  .watch-form-options,
  .watch-form-base,
  .watch-rule-fields { grid-template-columns: 1fr; }
  .watch-form-symbol,
  .watch-rule-remove { grid-column: auto; }
}
</style>
