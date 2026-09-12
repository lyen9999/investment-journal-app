<script setup lang="ts">
import { reactive, watch } from 'vue'
import type { AccountSetting } from '../../utils/account'

const props = defineProps<{ settings: AccountSetting | null; saving: boolean }>()
const emit = defineEmits<{ save: [settings: Partial<AccountSetting>] }>()

const form = reactive({
  maintenanceMode: false,
  maintenanceMessage: '',
  dailyBatchEnabled: true,
  displayName: '投資日誌',
})
const localError = reactive({ message: '' })

watch(() => props.settings, (value) => {
  if (!value) return
  form.maintenanceMode = value.maintenanceMode
  form.maintenanceMessage = value.maintenanceMessage
  form.dailyBatchEnabled = value.dailyBatchEnabled
  form.displayName = value.displayName
}, { immediate: true })

function save(): void {
  localError.message = ''
  if (!form.displayName.trim()) {
    localError.message = '請填寫系統顯示名稱。'
    return
  }
  emit('save', {
    maintenanceMode: form.maintenanceMode,
    maintenanceMessage: form.maintenanceMessage,
    dailyBatchEnabled: form.dailyBatchEnabled,
    displayName: form.displayName.trim(),
  })
}
</script>

<template>
  <section class="admin-settings" aria-labelledby="admin-settings-title">
    <div class="admin-section-head">
      <div>
        <p class="admin-kicker">這裡只放不敏感的設定</p>
        <h3 id="admin-settings-title">系統設定</h3>
      </div>
    </div>

    <p v-if="!settings" class="admin-muted">系統設定還沒載入。</p>
    <form v-else class="admin-settings-form" @submit.prevent="save">
      <label class="admin-switch"><input v-model="form.maintenanceMode" type="checkbox"><span><strong>顯示維護提示</strong><small>目前只會儲存設定並顯示在管理頁，不會讓網站停止服務。</small></span></label>
      <label class="admin-field"><span>維護提示</span><textarea v-model="form.maintenanceMessage" rows="3" maxlength="300"></textarea></label>
      <label class="admin-switch"><input v-model="form.dailyBatchEnabled" type="checkbox"><span><strong>啟用每日資料整理</strong><small>關閉後，每日整理會跳過這次執行。</small></span></label>
      <label class="admin-field"><span>系統顯示名稱</span><input v-model="form.displayName" type="text" maxlength="80" required></label>
      <p v-if="localError.message" class="admin-inline-error" role="alert">{{ localError.message }}</p>
      <button class="admin-save-button" type="submit" :disabled="saving">{{ saving ? '儲存中…' : '更新設定' }}</button>
      <p class="admin-muted">API key、行情來源順序和排程不在這裡設定，也不會送到瀏覽器。</p>
    </form>
  </section>
</template>

<style scoped>
.admin-settings { min-width: 0; }
.admin-section-head { margin-bottom: 16px; }
.admin-kicker { margin: 0 0 5px; color: var(--quiet); font-size: 10px; }
.admin-settings h3 { margin: 0; color: var(--foreground, var(--ink)); font-size: 19px; }
.admin-settings-form { display: grid; gap: 15px; }
.admin-switch { display: flex; align-items: flex-start; gap: 9px; cursor: pointer; }
.admin-switch input { margin-top: 2px; accent-color: var(--green); }
.admin-switch span { display: grid; gap: 3px; }
.admin-switch strong { color: var(--foreground, var(--ink)); font-size: 12px; font-weight: 600; }
.admin-switch small, .admin-muted { color: var(--muted); font-size: 10px; line-height: 1.55; }
.admin-field { display: grid; gap: 6px; }
.admin-field > span { color: var(--muted); font-size: 11px; }
.admin-field input, .admin-field textarea { width: 100%; box-sizing: border-box; padding: 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--foreground, var(--ink)); font: inherit; font-size: 12px; }
.admin-field textarea { resize: vertical; }
.admin-save-button { min-height: 34px; border: 1px solid var(--green); border-radius: 6px; background: var(--green); color: var(--surface); font: inherit; font-size: 11px; cursor: var(--cur-edit, pointer); }
.admin-save-button:hover { filter: brightness(.95); }
.admin-save-button:disabled { opacity: .55; cursor: not-allowed; }
.admin-inline-error { margin: 0; color: var(--terracotta); font-size: 11px; }
</style>
