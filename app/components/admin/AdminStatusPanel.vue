<script setup lang="ts">
import { computed } from 'vue'
import type { AdminSystemStatus, SystemCheck } from '../../utils/account'

const props = defineProps<{ status: AdminSystemStatus | null; loading: boolean }>()
const emit = defineEmits<{ refresh: [] }>()

const checks = computed(() => props.status ? Object.values(props.status.checks) : [])

function statusLabel(status: SystemCheck['status']): string {
  return {
    ok: '正常',
    partial: '部分可用',
    not_configured: '尚未設定',
    manual: '請手動確認',
    unavailable: '無法檢查',
  }[status]
}

function formatTime(value: string | null): string {
  return value ? new Date(value).toLocaleString('zh-TW') : '—'
}
</script>

<template>
  <section class="admin-status" aria-labelledby="admin-status-title">
    <div class="admin-section-head">
      <div>
        <p class="admin-kicker">今天系統運作得怎麼樣</p>
        <h3 id="admin-status-title">系統狀態</h3>
      </div>
      <button type="button" :disabled="loading" @click="emit('refresh')">{{ loading ? '檢查中…' : '再檢查一次' }}</button>
    </div>

    <p v-if="loading && !status" class="admin-muted" role="status">正在看看系統狀態…</p>
    <div v-else class="admin-check-grid">
      <article v-for="item in checks" :key="item.label" class="admin-check" :class="`admin-check-${item.status}`">
        <div><strong>{{ item.label }}</strong><span>{{ statusLabel(item.status) }}</span></div>
        <p>{{ item.detail }}</p>
      </article>
    </div>

    <div v-if="status?.latestJobRun" class="admin-job-run">
      <strong>最近一次每日整理</strong>
      <span>{{ status.latestJobRun.runDate }} · {{ status.latestJobRun.status }} · 完成時間 {{ formatTime(status.latestJobRun.finishedAt) }}</span>
      <span>共 {{ status.latestJobRun.processedCount }} · 成功 {{ status.latestJobRun.successCount }} · 完成一部分 {{ status.latestJobRun.partialCount }} · 失敗 {{ status.latestJobRun.failedCount }}</span>
      <p v-if="status.latestJobRun.errorMessage">{{ status.latestJobRun.errorMessage }}</p>
    </div>
    <p v-else-if="status" class="admin-muted">目前還沒有每日整理的執行紀錄。</p>
  </section>
</template>

<style scoped>
.admin-status { padding-bottom: 22px; border-bottom: 1px solid var(--line); }
.admin-section-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 15px; }
.admin-kicker { margin: 0 0 5px; color: var(--quiet); font-size: 10px; }
.admin-status h3 { margin: 0; color: var(--foreground, var(--ink)); font-size: 19px; }
.admin-section-head button { min-height: 30px; padding: 5px 9px; border: 1px solid var(--line); border-radius: 5px; background: transparent; color: var(--foreground, var(--ink)); font: inherit; font-size: 10px; cursor: pointer; }
.admin-section-head button:hover { background: var(--green-soft); }
.admin-section-head button:disabled { opacity: .55; cursor: not-allowed; }
.admin-check-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; }
.admin-check { min-height: 83px; padding: 11px; border: 1px solid var(--line); border-radius: 7px; background: var(--canvas); }
.admin-check > div { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.admin-check strong { color: var(--foreground, var(--ink)); font-size: 11px; }
.admin-check span { color: var(--muted); font-size: 10px; white-space: nowrap; }
.admin-check p { margin: 8px 0 0; color: var(--muted); font-size: 10px; line-height: 1.55; }
.admin-check-ok { border-color: color-mix(in srgb, var(--green) 35%, var(--line)); }
.admin-check-ok span { color: var(--green); }
.admin-check-partial, .admin-check-not_configured, .admin-check-manual { border-color: color-mix(in srgb, var(--ochre) 40%, var(--line)); }
.admin-check-partial span, .admin-check-not_configured span, .admin-check-manual span { color: var(--ochre); }
.admin-check-unavailable { border-color: color-mix(in srgb, var(--terracotta) 40%, var(--line)); }
.admin-check-unavailable span { color: var(--terracotta); }
.admin-job-run { display: grid; gap: 4px; margin-top: 13px; padding: 11px; border: 1px solid var(--line-light); border-radius: 7px; color: var(--muted); font-size: 10px; }
.admin-job-run strong { color: var(--foreground, var(--ink)); font-size: 11px; }
.admin-job-run p { margin: 3px 0 0; color: var(--terracotta); }
.admin-muted { color: var(--muted); font-size: 12px; }
@media (max-width: 800px) { .admin-check-grid { grid-template-columns: 1fr 1fr; } }
@media (max-width: 520px) { .admin-check-grid { grid-template-columns: 1fr; } }
</style>
