<script setup lang="ts">
import { computed } from 'vue'
import { themePreferenceLabels, themePreferences, type ThemePreference } from '../../utils/theme-preferences'

const props = defineProps<{
  enabled: boolean
  preference: ThemePreference
  loading: boolean
  saving: boolean
  persistenceLabel: string
  message: string
  error: string
}>()

const emit = defineEmits<{
  save: [preference: ThemePreference]
}>()

const disabled = computed(() => !props.enabled || props.loading || props.saving)

function choose(next: ThemePreference): void {
  if (disabled.value || next === props.preference) return
  emit('save', next)
}
</script>

<template>
  <section class="theme-preferences" aria-labelledby="theme-preferences-title">
    <div class="theme-preferences-head">
      <div>
        <p class="theme-preferences-kicker">主題偏好</p>
        <h2 id="theme-preferences-title">選擇畫面的顯示主題</h2>
        <p class="theme-preferences-intro">未登入或帳號未啟用時，一律跟著裝置系統設定，不能自訂。</p>
      </div>
      <span class="theme-preferences-storage">{{ persistenceLabel }}</span>
    </div>

    <p v-if="loading" class="theme-preferences-message" role="status">正在載入你的主題偏好…</p>
    <p v-else-if="!enabled" class="theme-preferences-message" role="status">登入且帳號啟用後，就能調整主題偏好；現在跟著裝置系統設定。</p>

    <div class="theme-option-grid" role="radiogroup" aria-labelledby="theme-preferences-title">
      <button
        v-for="option in themePreferences"
        :key="option"
        type="button"
        class="theme-option-card"
        :class="{ 'theme-option-active': preference === option }"
        role="radio"
        :aria-checked="preference === option"
        :disabled="disabled"
        @click="choose(option)"
      >
        {{ themePreferenceLabels[option] }}
      </button>
    </div>

    <p v-if="message" class="theme-preferences-message theme-preferences-success" role="status" aria-live="polite">{{ message }}</p>
    <p v-if="error" class="theme-preferences-message theme-preferences-error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.theme-preferences { grid-column: 1 / -1; padding: 24px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.theme-preferences-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.theme-preferences-kicker { margin: 0 0 6px; color: var(--quiet); font-size: 11px; }
.theme-preferences h2 { margin: 0; color: var(--foreground, var(--ink)); font-size: 22px; }
.theme-preferences-intro { max-width: 66ch; margin: 8px 0 0; color: var(--muted); font-size: 12px; line-height: 1.6; }
.theme-preferences-storage { padding: 5px 9px; border-radius: 999px; background: var(--green-soft); color: var(--green); font-size: 10px; font-weight: 700; white-space: nowrap; }
.theme-option-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 22px; }
.theme-option-card { min-height: 40px; padding: 10px; border: 1px solid var(--line-light); border-radius: 7px; background: transparent; color: var(--foreground, var(--ink)); font: inherit; font-size: 12px; cursor: pointer; }
.theme-option-card:hover:not(:disabled) { background: var(--green-soft); }
.theme-option-active { border-color: var(--green); background: var(--green-soft); font-weight: 700; }
.theme-option-card:disabled { cursor: not-allowed; opacity: .55; }
.theme-preferences-message { margin: 14px 0 0; color: var(--muted); font-size: 11px; line-height: 1.5; }
.theme-preferences-success { color: var(--green); }
.theme-preferences-error { color: var(--terracotta); }
@media (max-width: 700px) {
  .theme-preferences { padding: 18px; }
  .theme-preferences-head { display: grid; gap: 10px; }
  .theme-option-grid { grid-template-columns: 1fr; }
}
</style>
