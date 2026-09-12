<script setup lang="ts">
import type { SupabaseClient } from '@supabase/supabase-js'
import { shallowRef } from 'vue'
import {
  buildExportBundle,
  buildReadableCsv,
  serializeJsonBackup,
  type ExportBundleInput,
  type ExportRow,
} from '../../utils/data-export'

const props = defineProps<{
  client: SupabaseClient | null
  userId: string | null
  enabled: boolean
}>()

type ExportKind = 'json' | 'csv'
type QueryResult = { data: any; error: any }
const pageSize = 1000
const downloading = shallowRef<ExportKind | ''>('')
const message = shallowRef('')
const error = shallowRef('')

async function exportData(kind: ExportKind): Promise<void> {
  if (downloading.value || !props.enabled || !props.client || !props.userId) return

  downloading.value = kind
  message.value = ''
  error.value = ''
  try {
    const { data: auth, error: authError } = await props.client.auth.getUser()
    if (authError) throw authError
    if (!auth.user || auth.user.id !== props.userId) throw new Error('登入狀態已變更，請重新整理頁面。')

    const bundle = buildExportBundle(await loadExportInput(props.client, props.userId))
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date())
    if (kind === 'json') {
      downloadTextFile(serializeJsonBackup(bundle), `investment-journal-backup-${date}.json`, 'application/json;charset=utf-8')
      message.value = 'JSON 完整備份已下載。'
    } else {
      downloadTextFile(buildReadableCsv(bundle), `investment-journal-data-${date}.csv`, 'text/csv;charset=utf-8')
      message.value = 'CSV 可讀資料已下載。'
    }
  } catch {
    error.value = '資料目前匯出不了，請稍後再試。'
  } finally {
    downloading.value = ''
  }
}

async function loadExportInput(client: SupabaseClient, userId: string): Promise<ExportBundleInput> {
  const portfolio = await readSingle(client.from('portfolios').select('*').eq('user_id', userId).maybeSingle())
  const portfolioId = typeof portfolio?.id === 'string' ? portfolio.id : null
  const scoped = (table: string, filterPortfolio = false): Promise<ExportRow[]> => {
    if (filterPortfolio && !portfolioId) return Promise.resolve([])
    return readAllRows((from, to) => {
      let query = client.from(table).select('*').eq('user_id', userId)
      if (filterPortfolio) query = query.eq('portfolio_id', portfolioId)
      return query.order('created_at', { ascending: true }).range(from, to)
    })
  }

  const [trades, cashDividends, corporateEvents, portfolioBaselineVersions, portfolioLedgerSnapshots, goals, watchConditions, dailyAssetSnapshots, dailyDataStatus, dailyAiConclusions, journalEntries] = await Promise.all([
    scoped('trades', true),
    scoped('cash_dividends', true),
    scoped('corporate_events', true),
    scoped('portfolio_baseline_versions', true),
    scoped('portfolio_ledger_snapshots', true),
    scoped('goals'),
    scoped('watch_conditions'),
    scoped('daily_asset_snapshots'),
    scoped('daily_data_status'),
    scoped('daily_ai_conclusions'),
    scoped('journal_entries'),
  ])

  return {
    userId,
    portfolio,
    trades,
    cashDividends,
    corporateEvents,
    portfolioBaselineVersions,
    portfolioLedgerSnapshots,
    goals,
    watchConditions,
    dailyAssetSnapshots,
    dailyDataStatus,
    dailyAiConclusions,
    journalEntries,
  }
}

async function readAllRows(buildQuery: (from: number, to: number) => PromiseLike<QueryResult>): Promise<ExportRow[]> {
  const rows: ExportRow[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error: queryError } = await buildQuery(from, from + pageSize - 1)
    if (queryError) throw queryError
    const page = Array.isArray(data) ? data.filter(isRecord) : []
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}

async function readSingle(request: PromiseLike<QueryResult>): Promise<ExportRow | null> {
  const { data, error: queryError } = await request
  if (queryError) throw queryError
  return isRecord(data) ? data : null
}

function isRecord(value: unknown): value is ExportRow {
  return typeof value === 'object' && value !== null
}

function downloadTextFile(text: string, filename: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}
</script>

<template>
  <section class="data-export-panel" aria-labelledby="data-export-title">
    <div class="data-export-head">
      <div>
        <p class="data-export-kicker">資料帶走</p>
        <h2 id="data-export-title">匯出我的資料</h2>
      </div>
      <span class="data-export-badge">只下載到你的裝置</span>
    </div>
    <p class="data-export-intro">想備份或自己整理資料時，可以隨時下載。匯出不會把資料送到其他服務。</p>
    <div class="data-export-actions">
      <button type="button" :disabled="!enabled || Boolean(downloading)" @click="exportData('json')">
        {{ downloading === 'json' ? '準備 JSON…' : '下載 JSON 完整備份' }}
      </button>
      <button type="button" :disabled="!enabled || Boolean(downloading)" @click="exportData('csv')">
        {{ downloading === 'csv' ? '準備 CSV…' : '下載 CSV 可讀資料' }}
      </button>
    </div>
    <p class="data-export-note">JSON 會保留交易與企業事件版本歷史；CSV 只列出目前有效交易、股利與企業事件。</p>
    <p v-if="message" class="data-export-message" role="status">{{ message }}</p>
    <p v-if="error" class="data-export-message data-export-message-error" role="alert">{{ error }}</p>
    <p v-if="!enabled" class="data-export-note">登入且帳號啟用後，就能下載自己的資料。</p>
  </section>
</template>

<style scoped>
.data-export-panel { grid-column: 1 / -1; padding: 24px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.data-export-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.data-export-kicker { margin: 0 0 6px; color: var(--quiet); font-size: 11px; }
.data-export-panel h2 { margin: 0; color: var(--foreground, var(--ink)); font-size: 22px; }
.data-export-badge { padding: 5px 9px; border: 1px solid var(--line-light); border-radius: 999px; color: var(--muted); font-size: 11px; white-space: nowrap; }
.data-export-intro { margin: 18px 0 0; color: var(--muted); font-size: 13px; line-height: 1.7; }
.data-export-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
.data-export-actions button { min-height: 36px; padding: 8px 13px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--foreground, var(--ink)); font: inherit; font-size: 12px; cursor: pointer; }
.data-export-actions button:first-child { border-color: var(--ink); background: var(--ink); color: var(--surface); }
.data-export-actions button:hover { transform: translateY(-1px); }
.data-export-actions button:disabled { opacity: .55; cursor: not-allowed; transform: none; }
.data-export-note, .data-export-message { margin: 12px 0 0; color: var(--quiet); font-size: 11px; line-height: 1.6; }
.data-export-message { color: var(--green); }
.data-export-message-error { color: var(--terracotta); }
@media (max-width: 700px) {
  .data-export-panel { padding: 18px; }
  .data-export-head { flex-direction: column; gap: 10px; }
  .data-export-actions { display: grid; }
  .data-export-actions button { width: 100%; }
}
</style>
