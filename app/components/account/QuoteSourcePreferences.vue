<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import {
  createDefaultQuoteSourcePreferences,
  quoteSourceLabel,
  type QuoteMarket,
  type QuoteSourcePreferences,
} from '../../utils/quote-sources'

const props = defineProps<{
  enabled: boolean
  preferences: QuoteSourcePreferences
  loading: boolean
  saving: boolean
  persistenceLabel: string
  message: string
  error: string
}>()

const emit = defineEmits<{
  save: [preferences: QuoteSourcePreferences]
}>()

const markets: Array<{ key: QuoteMarket; label: string; description: string }> = [
  { key: 'TW', label: '台股', description: '台股持股會依這個順序嘗試行情來源。' },
  { key: 'US', label: '美股', description: '美股持股會依這個順序嘗試行情來源。' },
]

const draft = shallowRef(clonePreferences(props.preferences))
const disabled = computed(() => !props.enabled || props.loading || props.saving)
const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(props.preferences))

watch(() => props.preferences, (value) => {
  draft.value = clonePreferences(value)
})

function clonePreferences(value: QuoteSourcePreferences): QuoteSourcePreferences {
  return { TW: [...value.TW], US: [...value.US] }
}

function moveSource(market: QuoteMarket, index: number, offset: number): void {
  const order = [...draft.value[market]]
  const nextIndex = Math.max(0, Math.min(order.length - 1, index + offset))
  if (nextIndex === index) return

  const [source] = order.splice(index, 1)
  if (!source) return
  order.splice(nextIndex, 0, source)
  draft.value = { ...draft.value, [market]: order }
}

function restoreDefaults(): void {
  draft.value = createDefaultQuoteSourcePreferences()
}

function save(): void {
  emit('save', clonePreferences(draft.value))
}
</script>

<template>
  <section class="quote-preferences" aria-labelledby="quote-preferences-title">
    <div class="quote-preferences-head">
      <div>
        <p class="quote-preferences-kicker">行情來源</p>
        <h2 id="quote-preferences-title">你想先問哪個來源？</h2>
        <p class="quote-preferences-intro">調整後只會改變行情 fallback 順序，不會改動投資資料；每筆行情仍會顯示實際用到的來源。</p>
      </div>
      <span class="quote-preferences-storage">{{ persistenceLabel }}</span>
    </div>

    <p v-if="loading" class="quote-preferences-message" role="status">正在載入你的來源順序…</p>
    <p v-else-if="!enabled" class="quote-preferences-message" role="status">登入且帳號啟用後，就能調整行情來源順序。</p>

    <form class="quote-preferences-form" @submit.prevent="save">
      <div class="quote-market-grid">
        <fieldset v-for="market in markets" :key="market.key" class="quote-market-card" :disabled="disabled">
          <legend>{{ market.label }}</legend>
          <p>{{ market.description }}</p>
          <ol class="quote-source-list">
            <li v-for="(source, index) in draft[market.key]" :key="source" class="quote-source-row">
              <span class="quote-source-index" aria-hidden="true">{{ index + 1 }}</span>
              <div class="quote-source-copy">
                <strong>{{ quoteSourceLabel(source) }}</strong>
                <small>{{ index === 0 ? '優先嘗試' : '前面不可用時接著嘗試' }}</small>
              </div>
              <div class="quote-source-actions">
                <button
                  type="button"
                  :disabled="disabled || index === 0"
                  :aria-label="`將 ${quoteSourceLabel(source)} 在${market.label}的順序上移`"
                  @click="moveSource(market.key, index, -1)"
                >上移</button>
                <button
                  type="button"
                  :disabled="disabled || index === draft[market.key].length - 1"
                  :aria-label="`將 ${quoteSourceLabel(source)} 在${market.label}的順序下移`"
                  @click="moveSource(market.key, index, 1)"
                >下移</button>
              </div>
            </li>
          </ol>
        </fieldset>
      </div>

      <div class="quote-preferences-actions">
        <button class="quote-save-button" type="submit" :disabled="disabled || !dirty">{{ saving ? '保存中…' : '保存來源順序' }}</button>
        <button class="quote-reset-button" type="button" :disabled="disabled" @click="restoreDefaults">恢復預設順序</button>
      </div>
    </form>

    <p v-if="message" class="quote-preferences-message quote-preferences-success" role="status" aria-live="polite">{{ message }}</p>
    <p v-if="error" class="quote-preferences-message quote-preferences-error" role="alert">{{ error }}</p>
    <p class="quote-preferences-footnote">若某個來源沒有金鑰、回傳不完整或暫時連不上，系統會往下一個來源嘗試；全部不可用時，會保留最後可用價格並標示狀態。</p>
  </section>
</template>

<style scoped>
.quote-preferences { grid-column: 1 / -1; padding: 24px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.quote-preferences-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.quote-preferences-kicker { margin: 0 0 6px; color: var(--quiet); font-size: 11px; }
.quote-preferences h2 { margin: 0; color: var(--foreground, var(--ink)); font-size: 22px; }
.quote-preferences-intro { max-width: 66ch; margin: 8px 0 0; color: var(--muted); font-size: 12px; line-height: 1.6; }
.quote-preferences-storage { padding: 5px 9px; border-radius: 999px; background: var(--green-soft); color: var(--green); font-size: 10px; font-weight: 700; white-space: nowrap; }
.quote-market-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 22px; }
.quote-market-card { min-width: 0; margin: 0; padding: 15px; border: 1px solid var(--line-light); border-radius: 8px; }
.quote-market-card legend { padding: 0 6px; color: var(--foreground, var(--ink)); font-size: 14px; font-weight: 700; }
.quote-market-card > p { margin: 0 0 12px; color: var(--muted); font-size: 11px; line-height: 1.5; }
.quote-source-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.quote-source-row { display: grid; grid-template-columns: 24px minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 9px; border: 1px solid var(--line-light); border-radius: 7px; background: color-mix(in srgb, var(--surface) 78%, var(--green-soft)); }
.quote-source-index { display: grid; width: 24px; height: 24px; place-items: center; border-radius: 50%; background: var(--green-soft); color: var(--green); font-size: 11px; font-weight: 800; }
.quote-source-copy { display: grid; gap: 3px; min-width: 0; }
.quote-source-copy strong { overflow: hidden; color: var(--foreground, var(--ink)); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.quote-source-copy small { color: var(--quiet); font-size: 10px; }
.quote-source-actions { display: flex; gap: 5px; }
.quote-source-actions button, .quote-reset-button, .quote-save-button { min-height: 30px; padding: 5px 8px; border: 1px solid var(--line); border-radius: 5px; background: transparent; color: var(--foreground, var(--ink)); font: inherit; font-size: 10px; cursor: pointer; }
.quote-source-actions button:hover, .quote-reset-button:hover { background: var(--green-soft); }
.quote-source-actions button:disabled, .quote-reset-button:disabled, .quote-save-button:disabled { cursor: not-allowed; opacity: .5; }
.quote-preferences-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.quote-save-button { border-color: var(--green); background: var(--green); color: var(--surface); }
.quote-save-button:not(:disabled) { cursor: var(--cur-edit, pointer); }
.quote-save-button:hover { filter: brightness(.95); }
.quote-preferences-message { margin: 14px 0 0; color: var(--muted); font-size: 11px; line-height: 1.5; }
.quote-preferences-success { color: var(--green); }
.quote-preferences-error { color: var(--terracotta); }
.quote-preferences-footnote { margin: 16px 0 0; color: var(--quiet); font-size: 10px; line-height: 1.6; }
@media (max-width: 700px) {
  .quote-preferences { padding: 18px; }
  .quote-preferences-head { display: grid; gap: 10px; }
  .quote-market-grid { grid-template-columns: 1fr; }
  .quote-source-row { grid-template-columns: 24px minmax(0, 1fr); }
  .quote-source-actions { grid-column: 2; }
  .quote-source-actions button { flex: 1; }
}
</style>
