<script setup lang="ts">
import type { SupabaseClient } from '@supabase/supabase-js'
import { shallowRef } from 'vue'
import { parseImportBackup, type ImportPreview } from '../../utils/data-import'

const props = defineProps<{
  client: SupabaseClient | null
  userId: string | null
  enabled: boolean
}>()

const emit = defineEmits<{ imported: [] }>()
const maxFileSize = 10 * 1024 * 1024
const fileName = shallowRef('')
const preview = shallowRef<ImportPreview | null>(null)
const parsedBackup = shallowRef<ReturnType<typeof parseImportBackup> | null>(null)
const reading = shallowRef(false)
const importing = shallowRef(false)
const message = shallowRef('')
const error = shallowRef('')

async function handleFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  resetFeedback()
  fileName.value = file?.name ?? ''
  preview.value = null
  parsedBackup.value = null
  if (!file) return
  if (!props.enabled || !props.userId) {
    error.value = '登入且帳號啟用後，才能匯入資料。'
    return
  }
  if (file.size > maxFileSize) {
    error.value = '檔案不可超過 10 MB。'
    return
  }

  reading.value = true
  try {
    const value: unknown = JSON.parse(await file.text())
    const parsed = parseImportBackup(value, props.userId)
    parsedBackup.value = parsed
    preview.value = parsed.preview
  } catch (reason) {
    fileName.value = ''
    error.value = reason instanceof Error ? reason.message : 'JSON 備份檔目前讀不了。'
  } finally {
    reading.value = false
  }
}

async function confirmImport(): Promise<void> {
  if (importing.value || !parsedBackup.value || !props.enabled || !props.client || !props.userId) return
  if (!window.confirm('匯入只接受空白投資組合，且不會合併或覆蓋現有資料。要繼續嗎？')) return

  importing.value = true
  resetFeedback()
  try {
    const { error: importError } = await props.client.rpc('import_portfolio_backup', {
      p_backup: parsedBackup.value.bundle,
    })
    if (importError) throw importError
    message.value = '匯入完成，正在重新整理你的資料。'
    parsedBackup.value = null
    preview.value = null
    fileName.value = ''
    emit('imported')
  } catch {
    error.value = '匯入沒有完成，也沒有留下部分資料；請確認投資組合仍為空白，並已套用最新 setup.sql。'
  } finally {
    importing.value = false
  }
}

function clearImport(): void {
  fileName.value = ''
  preview.value = null
  parsedBackup.value = null
  resetFeedback()
}

function resetFeedback(): void {
  message.value = ''
  error.value = ''
}
</script>

<template>
  <section class="data-import-panel" aria-labelledby="data-import-title">
    <div class="data-import-head">
      <div>
        <p class="data-import-kicker">資料帶回來</p>
        <h2 id="data-import-title">匯入 JSON 備份</h2>
      </div>
      <span class="data-import-badge">只接受空白投資組合</span>
    </div>
    <p class="data-import-intro">先選擇本工具下載的 JSON 完整備份，確認內容後才會寫入。已有資料時不會自動合併或覆蓋。</p>
    <div class="data-import-file-row">
      <label for="data-import-file">選擇 JSON 檔案</label>
      <input id="data-import-file" type="file" accept="application/json,.json" :disabled="!enabled || reading || importing" @change="handleFileChange">
      <span v-if="fileName" class="data-import-file-name">{{ fileName }}</span>
    </div>
    <p v-if="reading" class="data-import-message" role="status">正在讀取並驗證檔案…</p>
    <div v-if="preview" class="data-import-preview" aria-live="polite">
      <strong>預覽資料</strong>
      <dl>
        <div><dt>投資組合</dt><dd>{{ preview.hasPortfolio ? `${preview.holdingCount} 檔目前持股` : '沒有投資組合資料' }}</dd></div>
        <div><dt>交易與事件</dt><dd>{{ preview.tradeCount }} 筆交易（{{ preview.activeTradeCount }} 筆有效）・{{ preview.cashDividendCount }} 筆現金股利・{{ preview.corporateEventCount }} 筆企業事件</dd></div>
        <div><dt>版本記錄</dt><dd>{{ preview.baselineVersionCount }} 筆起算版本・{{ preview.ledgerSnapshotCount }} 筆歷史快照</dd></div>
        <div><dt>其他資料</dt><dd>{{ preview.goalCount }} 個目標・{{ preview.watchConditionCount }} 個留意條件・{{ preview.journalCount }} 則筆記</dd></div>
        <div><dt>每日資料</dt><dd>{{ preview.snapshotCount }} 筆資產快照・{{ preview.conclusionCount }} 則 AI 結論</dd></div>
      </dl>
      <div class="data-import-actions">
        <button type="button" :disabled="importing" @click="confirmImport">{{ importing ? '匯入中…' : '確認匯入' }}</button>
        <button type="button" class="data-import-cancel" :disabled="importing" @click="clearImport">取消</button>
      </div>
    </div>
    <p v-if="message" class="data-import-message data-import-message-success" role="status">{{ message }}</p>
    <p v-if="error" class="data-import-message data-import-message-error" role="alert">{{ error }}</p>
    <p v-if="!enabled" class="data-import-note">登入且帳號啟用後，就能匯入自己的 JSON 備份。</p>
  </section>
</template>

<style scoped>
.data-import-panel { grid-column: 1 / -1; padding: 24px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.data-import-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.data-import-kicker { margin: 0 0 6px; color: var(--quiet); font-size: 11px; }
.data-import-panel h2 { margin: 0; color: var(--foreground, var(--ink)); font-size: 22px; }
.data-import-badge { padding: 5px 9px; border: 1px solid var(--line-light); border-radius: 999px; color: var(--muted); font-size: 11px; white-space: nowrap; }
.data-import-intro, .data-import-note { margin: 18px 0 0; color: var(--muted); font-size: 13px; line-height: 1.7; }
.data-import-file-row { display: grid; gap: 7px; margin-top: 18px; }
.data-import-file-row label { color: var(--foreground, var(--ink)); font-size: 12px; font-weight: 700; }
.data-import-file-row input { max-width: 430px; padding: 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--foreground, var(--ink)); font: inherit; font-size: 12px; }
.data-import-file-row input:disabled { opacity: .55; }
.data-import-file-name { color: var(--quiet); font-size: 11px; overflow-wrap: anywhere; }
.data-import-preview { margin-top: 18px; padding: 14px; border: 1px solid var(--line-light); border-radius: 8px; background: var(--canvas); }
.data-import-preview > strong { color: var(--foreground, var(--ink)); font-size: 12px; }
.data-import-preview dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 12px 0 0; }
.data-import-preview dl div { padding: 10px; border: 1px solid var(--line-light); border-radius: 6px; }
.data-import-preview dt { color: var(--quiet); font-size: 10px; }
.data-import-preview dd { margin: 5px 0 0; color: var(--foreground, var(--ink)); font-size: 12px; }
.data-import-actions { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 14px; }
.data-import-actions button { min-height: 34px; padding: 7px 12px; border: 1px solid var(--ink); border-radius: 6px; background: var(--ink); color: var(--surface); font: inherit; font-size: 12px; cursor: pointer; }
.data-import-actions .data-import-cancel { border-color: var(--line); background: var(--surface); color: var(--foreground, var(--ink)); }
.data-import-actions button:hover { transform: translateY(-1px); }
.data-import-actions button:disabled { opacity: .55; cursor: not-allowed; transform: none; }
.data-import-message { margin: 12px 0 0; color: var(--quiet); font-size: 11px; line-height: 1.6; }
.data-import-message-success { color: var(--green); }
.data-import-message-error { color: var(--terracotta); }
@media (max-width: 700px) {
  .data-import-panel { padding: 18px; }
  .data-import-head { flex-direction: column; gap: 10px; }
  .data-import-preview dl { grid-template-columns: 1fr; }
  .data-import-file-row input { max-width: none; width: 100%; }
  .data-import-actions { display: grid; }
  .data-import-actions button { width: 100%; }
}
</style>
