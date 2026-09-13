<script setup lang="ts">
import { onMounted, shallowRef } from 'vue'
import type { AccountSummary } from '../../utils/account'
import { useAccountApi } from '../../composables/useAccountApi'

const emit = defineEmits<{ deleted: [] }>()
const api = useAccountApi()
const account = shallowRef<AccountSummary | null>(null)
const loading = shallowRef(true)
const deleting = shallowRef(false)
const error = shallowRef('')
const confirmation = shallowRef('')

function statusLabel(status: AccountSummary['status']): string {
  return status === 'active' ? '啟用中' : '已停用'
}

function roleLabel(role: AccountSummary['role']): string {
  return role === 'admin' ? '管理者' : '一般使用者'
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    account.value = await api.getAccount()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '帳號資料目前讀不到'
  } finally {
    loading.value = false
  }
}

async function deleteAccount(): Promise<void> {
  if (confirmation.value !== 'DELETE') {
    error.value = '請先輸入 DELETE，確認你真的要刪除帳號。'
    return
  }
  if (!window.confirm('帳號和所有個人投資資料都會永久刪除，之後不能復原。要繼續嗎？')) return

  deleting.value = true
  error.value = ''
  try {
    await api.deleteAccount()
    emit('deleted')
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '帳號目前刪除不了'
  } finally {
    deleting.value = false
  }
}

onMounted(() => void load())
</script>

<template>
  <section class="account-status-card" aria-labelledby="account-title">
    <div class="account-panel-head">
      <div>
        <p class="account-kicker">帳號設定</p>
        <h2 id="account-title">目前的帳號狀態</h2>
      </div>
      <span v-if="account" class="account-status" :class="`account-status-${account.status}`">{{ statusLabel(account.status) }}</span>
    </div>

    <p v-if="loading" class="account-message" role="status">正在載入帳號資料…</p>
    <p v-else-if="error" class="account-message account-message-error" role="alert">{{ error }}</p>
    <template v-else-if="account">
      <div class="account-identity">
        <img v-if="account.avatarUrl" class="account-avatar" :src="account.avatarUrl" alt="">
        <div>
          <strong>{{ account.name }}</strong>
          <p>{{ account.email }}</p>
        </div>
      </div>
      <dl class="account-details">
        <div><dt>角色</dt><dd>{{ roleLabel(account.role) }}</dd></div>
        <div><dt>建立於</dt><dd>{{ account.createdAt ? new Date(account.createdAt).toLocaleString('zh-TW') : '—' }}</dd></div>
        <div><dt>最近登入</dt><dd>{{ account.lastSignInAt ? new Date(account.lastSignInAt).toLocaleString('zh-TW') : '—' }}</dd></div>
        <div v-if="account.disabledReason"><dt>停用原因</dt><dd>{{ account.disabledReason }}</dd></div>
      </dl>

      <div class="account-danger-zone">
        <div>
          <span>Danger Zone</span>
          <strong>永久刪除我的帳號</strong>
          <p>投資組合、交易、筆記、目標、條件、快照和 AI 結論都會一起刪除。</p>
        </div>
        <div class="account-delete-controls">
          <label for="account-delete-confirmation">輸入 DELETE</label>
          <input id="account-delete-confirmation" v-model="confirmation" type="text" autocomplete="off" :disabled="deleting">
          <button type="button" :disabled="deleting" @click="deleteAccount">{{ deleting ? '刪除中…' : '永久刪除帳號' }}</button>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.account-status-card { grid-column: 1 / -1; padding: 24px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.account-panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.account-kicker { margin: 0 0 6px; color: var(--quiet); font-size: 11px; }
.account-status-card h2 { margin: 0; color: var(--foreground, var(--ink)); font-size: 22px; }
.account-status { padding: 5px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap; }
.account-status-active { background: var(--green-soft); color: var(--green); }
.account-status-disabled { background: var(--terracotta-soft); color: var(--terracotta); }
.account-message { color: var(--muted); font-size: 13px; }
.account-message-error { color: var(--terracotta); }
.account-identity { display: flex; align-items: center; gap: 12px; margin-top: 22px; }
.account-avatar { width: 48px; height: 48px; border-radius: 50%; object-fit: cover; }
.account-identity strong { color: var(--foreground, var(--ink)); font-size: 15px; }
.account-identity p { margin: 4px 0 0; color: var(--muted); font-size: 12px; }
.account-details { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 22px 0 0; }
.account-details div { padding: 12px; border: 1px solid var(--line-light); border-radius: 8px; }
.account-details dt { color: var(--quiet); font-size: 11px; }
.account-details dd { margin: 5px 0 0; color: var(--foreground, var(--ink)); font-size: 12px; }
.account-danger-zone { display: flex; justify-content: space-between; gap: 20px; margin-top: 28px; padding: 16px; border: 1px solid color-mix(in srgb, var(--terracotta) 45%, var(--line)); border-radius: 8px; background: color-mix(in srgb, var(--terracotta-soft) 45%, transparent); }
.account-danger-zone > div:first-child { display: grid; gap: 5px; }
.account-danger-zone span { color: var(--terracotta); font-size: 10px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
.account-danger-zone strong { color: var(--foreground, var(--ink)); font-size: 13px; }
.account-danger-zone p { max-width: 58ch; margin: 0; color: var(--muted); font-size: 11px; line-height: 1.6; }
.account-delete-controls { display: grid; grid-template-columns: auto minmax(120px, 160px); align-content: center; gap: 7px 10px; min-width: 250px; }
.account-delete-controls label { color: var(--muted); font-size: 11px; }
.account-delete-controls input { min-height: 32px; padding: 6px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--foreground, var(--ink)); font: inherit; font-size: 12px; }
.account-delete-controls button { grid-column: 1 / -1; min-height: 32px; border: 1px solid var(--terracotta); border-radius: 6px; background: transparent; color: var(--terracotta); font: inherit; font-size: 11px; cursor: var(--cur-delete, pointer); }
.account-delete-controls button:hover { background: var(--terracotta-soft); }
.account-delete-controls button:disabled { opacity: .55; cursor: not-allowed; }
@media (max-width: 700px) {
  .account-status-card { padding: 18px; }
  .account-details { grid-template-columns: 1fr; }
  .account-danger-zone { flex-direction: column; }
  .account-delete-controls { min-width: 0; }
}
</style>
