<script setup lang="ts">
import { shallowRef } from 'vue'
import type { AccountSummary, AdminMutation } from '../../utils/account'

defineProps<{
  users: AccountSummary[]
  busyUserId: string | null
  currentUserId: string | null
}>()

const emit = defineEmits<{
  change: [payload: { userId: string; mutation: AdminMutation }]
  remove: [userId: string]
}>()

const disableTarget = shallowRef<string | null>(null)
const disableReason = shallowRef('')
const deleteTarget = shallowRef<string | null>(null)
const deleteConfirmation = shallowRef('')
const localError = shallowRef('')

function statusLabel(status: AccountSummary['status']): string {
  return status === 'active' ? '啟用中' : '已停用'
}

function roleLabel(role: AccountSummary['role']): string {
  return role === 'admin' ? '管理者' : '一般使用者'
}

function startDisable(userId: string): void {
  disableTarget.value = userId
  disableReason.value = ''
  localError.value = ''
}

function submitDisable(userId: string): void {
  const reason = disableReason.value.trim()
  if (!reason) {
    localError.value = '停用帳號前，請先寫下原因。'
    return
  }
  emit('change', { userId, mutation: { action: 'disable', reason } })
  disableTarget.value = null
  disableReason.value = ''
}

function enable(userId: string): void {
  localError.value = ''
  emit('change', { userId, mutation: { action: 'enable' } })
}

function changeRole(user: AccountSummary, event: Event): void {
  const select = event.target as HTMLSelectElement
  const role = select.value
  if (role !== 'user' && role !== 'admin') return
  if (role === user.role) return
  if (!window.confirm(`要把 ${user.email} 的角色改成「${roleLabel(role)}」嗎？`)) {
    select.value = user.role
    return
  }
  localError.value = ''
  emit('change', { userId: user.id, mutation: { action: 'role', role } })
}

function startDelete(userId: string): void {
  deleteTarget.value = userId
  deleteConfirmation.value = ''
  localError.value = ''
}

function submitDelete(userId: string): void {
  if (deleteConfirmation.value !== 'DELETE') {
    localError.value = '永久刪除前，請輸入 DELETE。'
    return
  }
  if (!window.confirm('這個帳號和所有個人投資資料都會永久刪除，之後不能復原。要繼續嗎？')) return
  emit('remove', userId)
  deleteTarget.value = null
  deleteConfirmation.value = ''
}

function formatTime(value: string | null): string {
  return value ? new Date(value).toLocaleString('zh-TW') : '—'
}
</script>

<template>
  <section class="admin-users" aria-labelledby="admin-users-title">
    <div class="admin-section-head">
      <div>
        <p class="admin-kicker">帳號與角色</p>
        <h3 id="admin-users-title">使用者帳號</h3>
      </div>
      <span class="admin-count">{{ users.length }} 個帳號</span>
    </div>

    <p v-if="localError" class="admin-inline-error" role="alert">{{ localError }}</p>
    <div class="admin-table-wrap">
      <table class="admin-table">
        <caption class="sr-only">使用者帳號、狀態與管理操作</caption>
        <thead>
          <tr><th scope="col">帳號</th><th scope="col">狀態</th><th scope="col">角色</th><th scope="col">最近登入</th><th scope="col">操作</th></tr>
        </thead>
        <tbody>
          <template v-for="user in users" :key="user.id">
            <tr>
              <td>
                <strong>{{ user.name }}</strong>
                <span>{{ user.email }}</span>
                <small>建立於 {{ formatTime(user.createdAt) }}</small>
              </td>
              <td>
                <span class="admin-pill" :class="`admin-pill-${user.status}`">{{ statusLabel(user.status) }}</span>
                <small v-if="user.disabledReason">{{ user.disabledReason }}</small>
              </td>
              <td>
                <select
                  :value="user.role"
                  :disabled="busyUserId === user.id || currentUserId === user.id"
                  :aria-label="`${user.email} 的角色`"
                  @change="changeRole(user, $event)"
                >
                  <option value="user">一般使用者</option>
                  <option value="admin">管理者</option>
                </select>
              </td>
              <td>{{ formatTime(user.lastSignInAt) }}</td>
              <td class="admin-actions">
                <template v-if="currentUserId !== user.id">
                  <button v-if="user.status === 'active'" type="button" :disabled="busyUserId === user.id" @click="startDisable(user.id)">停用</button>
                  <button v-else type="button" :disabled="busyUserId === user.id" @click="enable(user.id)">重新啟用</button>
                  <button class="admin-delete-trigger" type="button" :disabled="busyUserId === user.id" @click="startDelete(user.id)">刪除</button>
                </template>
                <span v-else class="admin-self-note">這是你的帳號</span>
              </td>
            </tr>
            <tr v-if="disableTarget === user.id" class="admin-action-row">
              <td colspan="5">
                <form class="admin-inline-form" @submit.prevent="submitDisable(user.id)">
                  <label :for="`disable-reason-${user.id}`">為什麼要停用？</label>
                  <input :id="`disable-reason-${user.id}`" v-model="disableReason" type="text" maxlength="500" required>
                  <button type="submit" :disabled="busyUserId === user.id">確認停用</button>
                  <button type="button" @click="disableTarget = null">取消</button>
                </form>
              </td>
            </tr>
            <tr v-if="deleteTarget === user.id" class="admin-action-row admin-danger-row">
              <td colspan="5">
                <form class="admin-inline-form" @submit.prevent="submitDelete(user.id)">
                  <strong>Danger Zone：永久刪除 {{ user.email }}</strong>
                  <label :for="`delete-confirmation-${user.id}`">輸入 DELETE</label>
                  <input :id="`delete-confirmation-${user.id}`" v-model="deleteConfirmation" type="text" autocomplete="off" required>
                  <button class="admin-delete-button" type="submit" :disabled="busyUserId === user.id">永久刪除</button>
                  <button type="button" @click="deleteTarget = null">取消</button>
                </form>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.admin-users { min-width: 0; }
.admin-section-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
.admin-kicker { margin: 0 0 5px; color: var(--quiet); font-size: 10px; }
.admin-users h3 { margin: 0; color: var(--foreground, var(--ink)); font-size: 19px; }
.admin-count { color: var(--muted); font-size: 11px; }
.admin-inline-error { color: var(--terracotta); font-size: 12px; }
.admin-table-wrap { overflow-x: auto; border: 1px solid var(--line); border-radius: 8px; }
.admin-table { width: 100%; min-width: 700px; border-collapse: collapse; color: var(--foreground, var(--ink)); font-size: 12px; }
.admin-table th, .admin-table td { padding: 11px 12px; border-bottom: 1px solid var(--line-light); text-align: left; vertical-align: top; }
.admin-table th { color: var(--quiet); font-size: 10px; font-weight: 600; white-space: nowrap; }
.admin-table tbody tr:last-child td { border-bottom: 0; }
.admin-table td:first-child { display: grid; gap: 3px; min-width: 190px; }
.admin-table td:first-child span, .admin-table td:first-child small, .admin-table td:nth-child(2) small { color: var(--muted); font-size: 10px; }
.admin-table td:nth-child(2) small { display: block; max-width: 160px; margin-top: 5px; line-height: 1.5; }
.admin-pill { display: inline-flex; width: max-content; padding: 4px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; }
.admin-pill-active { background: var(--green-soft); color: var(--green); }
.admin-pill-disabled { background: var(--terracotta-soft); color: var(--terracotta); }
.admin-table select, .admin-inline-form input { min-height: 30px; padding: 5px 7px; border: 1px solid var(--line); border-radius: 5px; background: var(--surface); color: var(--foreground, var(--ink)); font: inherit; font-size: 11px; }
.admin-actions { display: flex; flex-wrap: wrap; gap: 6px; min-width: 150px; }
.admin-actions button, .admin-inline-form button { min-height: 30px; padding: 5px 8px; border: 1px solid var(--line); border-radius: 5px; background: transparent; color: var(--foreground, var(--ink)); font: inherit; font-size: 10px; cursor: pointer; }
.admin-actions button:hover, .admin-inline-form button:hover { background: var(--green-soft); }
.admin-actions button:disabled, .admin-inline-form button:disabled { opacity: .5; cursor: not-allowed; }
.admin-delete-trigger, .admin-delete-button { border-color: var(--terracotta) !important; color: var(--terracotta) !important; }
.admin-delete-trigger:not(:disabled), .admin-delete-button:not(:disabled) { cursor: var(--cur-delete, pointer); }
.admin-self-note { color: var(--quiet); font-size: 10px; }
.admin-action-row td { background: color-mix(in srgb, var(--green-soft) 55%, transparent); }
.admin-danger-row td { background: color-mix(in srgb, var(--terracotta-soft) 55%, transparent); }
.admin-inline-form { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.admin-inline-form label { color: var(--muted); font-size: 11px; }
.admin-inline-form input { flex: 1 1 180px; }
.admin-inline-form strong { color: var(--terracotta); font-size: 11px; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
</style>
