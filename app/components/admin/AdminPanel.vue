<script setup lang="ts">
import { onMounted, shallowRef } from 'vue'
import AdminSettingsForm from './AdminSettingsForm.vue'
import AdminStatusPanel from './AdminStatusPanel.vue'
import AdminUsersTable from './AdminUsersTable.vue'
import { useAccountApi } from '../../composables/useAccountApi'
import type { AccountSetting, AccountSummary, AdminMutation, AdminSystemStatus } from '../../utils/account'

defineProps<{ currentUserId: string | null }>()
const api = useAccountApi()
const users = shallowRef<AccountSummary[]>([])
const settings = shallowRef<AccountSetting | null>(null)
const status = shallowRef<AdminSystemStatus | null>(null)
const loading = shallowRef(true)
const savingSettings = shallowRef(false)
const busyUserId = shallowRef<string | null>(null)
const error = shallowRef('')
const success = shallowRef('')

async function loadUsers(): Promise<void> {
  const data = await api.getAdminUsers()
  users.value = data.users
}

async function loadSettings(): Promise<void> {
  settings.value = await api.getAdminSettings()
}

async function loadStatus(): Promise<void> {
  status.value = await api.getAdminStatus()
}

async function refresh(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    await Promise.all([loadUsers(), loadSettings(), loadStatus()])
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '管理資料目前讀不到'
  } finally {
    loading.value = false
  }
}

async function changeUser(payload: { userId: string; mutation: AdminMutation }): Promise<void> {
  busyUserId.value = payload.userId
  error.value = ''
  success.value = ''
  try {
    await api.updateAdminUser(payload.userId, payload.mutation)
    await loadUsers()
    success.value = '帳號權限已更新。'
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '帳號變更目前做不到'
  } finally {
    busyUserId.value = null
  }
}

async function removeUser(userId: string): Promise<void> {
  busyUserId.value = userId
  error.value = ''
  success.value = ''
  try {
    await api.deleteAdminUser(userId)
    users.value = users.value.filter((user) => user.id !== userId)
    success.value = '帳號已刪除，相關個人資料也一起清除了。'
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '帳號目前刪除不了'
  } finally {
    busyUserId.value = null
  }
}

async function saveSettings(nextSettings: Partial<AccountSetting>): Promise<void> {
  savingSettings.value = true
  error.value = ''
  success.value = ''
  try {
    settings.value = await api.saveAdminSettings(nextSettings)
    await loadStatus()
    success.value = '系統設定已更新。'
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '系統設定目前儲存不了'
  } finally {
    savingSettings.value = false
  }
}

onMounted(() => void refresh())
</script>

<template>
  <section class="admin-panel" aria-labelledby="admin-panel-title">
    <div class="admin-panel-head">
      <div>
        <p class="admin-kicker">這裡只管理帳號和系統，不會看到投資內容</p>
        <h2 id="admin-panel-title">管理帳號與系統</h2>
      </div>
      <span class="admin-boundary">個人投資資料不會出現在這裡</span>
    </div>
    <p v-if="error" class="admin-message admin-message-error" role="alert">{{ error }}</p>
    <p v-if="success" class="admin-message admin-message-success" role="status">{{ success }}</p>

    <AdminStatusPanel :status="status" :loading="loading" @refresh="refresh" />
    <div class="admin-work-grid">
      <AdminUsersTable :users="users" :busy-user-id="busyUserId" :current-user-id="currentUserId" @change="changeUser" @remove="removeUser" />
      <AdminSettingsForm :settings="settings" :saving="savingSettings" @save="saveSettings" />
    </div>
  </section>
</template>

<style scoped>
.admin-panel { grid-column: 1 / -1; min-width: 0; padding: 24px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.admin-panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 22px; }
.admin-kicker { margin: 0 0 6px; color: var(--quiet); font-size: 10px; }
.admin-panel h2 { margin: 0; color: var(--foreground, var(--ink)); font-size: 24px; }
.admin-boundary { padding: 5px 8px; border-radius: 999px; background: var(--green-soft); color: var(--green); font-size: 10px; white-space: nowrap; }
.admin-message { margin: 0 0 14px; font-size: 12px; }
.admin-message-error { color: var(--terracotta); }
.admin-message-success { color: var(--green); }
.admin-work-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(260px, .7fr); gap: 24px; padding-top: 22px; }
@media (max-width: 980px) { .admin-work-grid { grid-template-columns: 1fr; } }
@media (max-width: 600px) { .admin-panel { padding: 18px; } .admin-panel-head { flex-direction: column; } }
</style>
