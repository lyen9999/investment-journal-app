<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import {
  aiSummaryFormatLabels,
  aiSummaryLengthLabels,
  aiSummaryLengths,
  createDefaultAiPreferences,
  type AiPortfolioSummaryFormat,
  type AiPortfolioSummaryLength,
  type AiPreferences,
  type AiSummaryFormat,
  type AiSummaryLength,
} from '../../utils/ai-preferences'

const props = defineProps<{
  enabled: boolean
  preferences: AiPreferences
  loading: boolean
  saving: boolean
  persistenceLabel: string
  message: string
  error: string
}>()

const emit = defineEmits<{
  save: [preferences: AiPreferences]
}>()

const accountLengthOptions: Array<{ value: AiSummaryLength; detail: string }> = [
  { value: 'off', detail: '保留原始資料，不自動產生 AI 摘要。' },
  { value: 'one_line', detail: '只顯示一句話重點。' },
  { value: 'short', detail: '一句話加上 2～4 個資料細節。' },
  { value: 'full', detail: '一句話加上較完整的 4～8 個資料細節。' },
]

const portfolioLengthOptions: Array<{ value: AiPortfolioSummaryLength; label: string; detail: string }> = [
  { value: 'account', label: '沿用帳號預設', detail: '跟著上面的帳號設定。' },
  { value: 'off', label: '關閉投組整理', detail: '不產生 AI 今日投資組合整理。' },
  ...aiSummaryLengths.filter((value) => value !== 'off').map((value) => ({
    value,
    label: aiSummaryLengthLabels[value],
    detail: `投組固定使用${aiSummaryLengthLabels[value]}。`,
  })),
]

const formatOptions: Array<{ value: AiSummaryFormat; detail: string }> = [
  { value: 'paragraph', detail: '細節以短段落呈現。' },
  { value: 'bullets', detail: '細節以條列呈現。' },
]

const portfolioFormatOptions: Array<{ value: AiPortfolioSummaryFormat; label: string; detail: string }> = [
  { value: 'account', label: '沿用帳號預設', detail: '跟著上面的帳號格式。' },
  ...formatOptions.map((option) => ({ ...option, label: aiSummaryFormatLabels[option.value] })),
]

const draft = shallowRef(clonePreferences(props.preferences))
const disabled = computed(() => !props.enabled || props.loading || props.saving)
const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(props.preferences))
const portfolioAiDisabled = computed(() => draft.value.portfolioLength === 'off' || (
  draft.value.portfolioLength === 'account' && draft.value.accountLength === 'off'
))

watch(() => props.preferences, (value) => {
  draft.value = clonePreferences(value)
})

function clonePreferences(value: AiPreferences): AiPreferences {
  return { ...value }
}

function restoreDefaults(): void {
  draft.value = createDefaultAiPreferences()
}

function save(): void {
  emit('save', clonePreferences(draft.value))
}
</script>

<template>
  <section class="ai-preferences" aria-labelledby="ai-preferences-title">
    <div class="ai-preferences-head">
      <div>
        <p class="ai-preferences-kicker">AI 偏好</p>
        <h2 id="ai-preferences-title">決定 AI 要整理到哪裡</h2>
        <p class="ai-preferences-intro">先設定一個你舒服的預設；投資組合可以另外覆寫。AI 只整理資料，不替你做買賣決定。</p>
      </div>
      <span class="ai-preferences-storage">{{ persistenceLabel }}</span>
    </div>

    <p v-if="loading" class="ai-preferences-message" role="status">正在載入你的 AI 偏好…</p>
    <p v-else-if="!enabled" class="ai-preferences-message" role="status">登入且帳號啟用後，就能調整 AI 偏好。</p>

    <form class="ai-preferences-form" @submit.prevent="save">
      <fieldset :disabled="disabled">
        <legend>帳號預設</legend>
        <p>這個設定會套用到 AI 今日整理與 AI 新聞摘要。</p>
        <div class="ai-option-grid">
          <label v-for="option in accountLengthOptions" :key="option.value" class="ai-option-card">
            <input v-model="draft.accountLength" type="radio" name="account-ai-length" :value="option.value">
            <span>
              <strong>{{ aiSummaryLengthLabels[option.value] }}</strong>
              <small>{{ option.detail }}</small>
            </span>
          </label>
        </div>

        <div class="ai-format-row">
          <span class="ai-field-label">細節格式</span>
          <label v-for="option in formatOptions" :key="option.value" class="ai-inline-option">
            <input v-model="draft.accountFormat" type="radio" name="account-ai-format" :value="option.value">
            <span>{{ aiSummaryFormatLabels[option.value] }}</span>
          </label>
        </div>
      </fieldset>

      <fieldset :disabled="disabled">
        <legend>投資組合覆寫</legend>
        <p>只影響 AI 今日投資組合整理；選擇「沿用」就會使用帳號預設。</p>
        <div class="ai-option-grid">
          <label v-for="option in portfolioLengthOptions" :key="option.value" class="ai-option-card">
            <input v-model="draft.portfolioLength" type="radio" name="portfolio-ai-length" :value="option.value">
            <span>
              <strong>{{ option.label }}</strong>
              <small>{{ option.detail }}</small>
            </span>
          </label>
        </div>

        <div class="ai-format-row">
          <span class="ai-field-label">投組細節格式</span>
          <label v-for="option in portfolioFormatOptions" :key="option.value" class="ai-inline-option">
            <input v-model="draft.portfolioFormat" type="radio" name="portfolio-ai-format" :value="option.value">
            <span>{{ option.label }}</span>
          </label>
        </div>

        <label class="ai-notes-option">
          <input v-model="draft.includeJournalNotes" type="checkbox" :disabled="portfolioAiDisabled">
          <span>
            <strong>允許 AI 使用投資筆記</strong>
            <small>預設關閉；開啟後只會使用最近最多 8 則，並列出這次實際使用的筆記。單則筆記仍要按下「請 AI 整理一句」才會整理。</small>
          </span>
        </label>
        <p v-if="portfolioAiDisabled" class="ai-hint">投組整理關閉中，筆記不會送給 AI。</p>
      </fieldset>

      <div class="ai-preferences-actions">
        <button class="ai-save-button" type="submit" :disabled="disabled || !dirty">{{ saving ? '保存中…' : '保存 AI 偏好' }}</button>
        <button class="ai-reset-button" type="button" :disabled="disabled" @click="restoreDefaults">恢復預設</button>
      </div>
    </form>

    <p v-if="message" class="ai-preferences-message ai-preferences-success" role="status" aria-live="polite">{{ message }}</p>
    <p v-if="error" class="ai-preferences-message ai-preferences-error" role="alert">{{ error }}</p>
    <p class="ai-preferences-footnote">關閉 AI 只停止 AI 整理，不會刪除既有的每日結論或筆記；重新開啟後，新的整理才會依新設定產生。</p>
  </section>
</template>

<style scoped>
.ai-preferences { grid-column: 1 / -1; padding: 24px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.ai-preferences-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.ai-preferences-kicker { margin: 0 0 6px; color: var(--quiet); font-size: 11px; }
.ai-preferences h2 { margin: 0; color: var(--foreground, var(--ink)); font-size: 22px; }
.ai-preferences-intro { max-width: 66ch; margin: 8px 0 0; color: var(--muted); font-size: 12px; line-height: 1.6; }
.ai-preferences-storage { padding: 5px 9px; border-radius: 999px; background: var(--green-soft); color: var(--green); font-size: 10px; font-weight: 700; white-space: nowrap; }
.ai-preferences-form { display: grid; gap: 16px; margin-top: 22px; }
.ai-preferences fieldset { min-width: 0; margin: 0; padding: 15px; border: 1px solid var(--line-light); border-radius: 8px; }
.ai-preferences legend { padding: 0 6px; color: var(--foreground, var(--ink)); font-size: 14px; font-weight: 700; }
.ai-preferences fieldset > p { margin: 0 0 12px; color: var(--muted); font-size: 11px; line-height: 1.5; }
.ai-option-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.ai-option-card { display: flex; align-items: flex-start; gap: 8px; min-width: 0; padding: 10px; border: 1px solid var(--line-light); border-radius: 7px; cursor: pointer; }
.ai-option-card:has(input:checked) { border-color: var(--green); background: var(--green-soft); }
.ai-option-card input, .ai-inline-option input, .ai-notes-option input { margin-top: 2px; accent-color: var(--green); }
.ai-option-card span, .ai-notes-option span { display: grid; gap: 3px; min-width: 0; }
.ai-option-card strong, .ai-notes-option strong { color: var(--foreground, var(--ink)); font-size: 12px; }
.ai-option-card small, .ai-notes-option small { color: var(--quiet); font-size: 10px; line-height: 1.5; }
.ai-format-row { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 16px; }
.ai-field-label { color: var(--foreground, var(--ink)); font-size: 11px; font-weight: 700; }
.ai-inline-option { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); font-size: 11px; cursor: pointer; }
.ai-notes-option { display: flex; align-items: flex-start; gap: 8px; margin-top: 16px; padding: 11px; border: 1px solid var(--line-light); border-radius: 7px; cursor: pointer; }
.ai-notes-option:has(input:checked) { border-color: var(--green); background: var(--green-soft); }
.ai-hint { margin: 9px 0 0 !important; color: var(--quiet) !important; }
.ai-preferences-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.ai-save-button, .ai-reset-button { min-height: 32px; padding: 6px 10px; border: 1px solid var(--line); border-radius: 5px; background: transparent; color: var(--foreground, var(--ink)); font: inherit; font-size: 10px; cursor: pointer; }
.ai-save-button { border-color: var(--green); background: var(--green); color: var(--surface); }
.ai-save-button:not(:disabled) { cursor: var(--cur-edit, pointer); }
.ai-reset-button:hover { background: var(--green-soft); }
.ai-save-button:hover { filter: brightness(.95); }
.ai-save-button:disabled, .ai-reset-button:disabled { cursor: not-allowed; opacity: .5; }
.ai-preferences-message { margin: 14px 0 0; color: var(--muted); font-size: 11px; line-height: 1.5; }
.ai-preferences-success { color: var(--green); }
.ai-preferences-error { color: var(--terracotta); }
.ai-preferences-footnote { margin: 16px 0 0; color: var(--quiet); font-size: 10px; line-height: 1.6; }
@media (max-width: 700px) {
  .ai-preferences { padding: 18px; }
  .ai-preferences-head { display: grid; gap: 10px; }
  .ai-option-grid { grid-template-columns: 1fr; }
  .ai-format-row { align-items: flex-start; flex-direction: column; gap: 8px; }
}
</style>
