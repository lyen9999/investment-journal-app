import { createError } from 'h3'
import type { AdminSystemStatus, AccountSetting, SystemCheck } from '../../../app/utils/account'
import { requireAdmin } from '../../utils/account-auth'

const JOB_NAME = 'investment-journal-daily-batch'

function settingFromRow(row: Record<string, unknown>): AccountSetting {
  return {
    maintenanceMode: row.maintenance_mode === true,
    maintenanceMessage: typeof row.maintenance_message === 'string' ? row.maintenance_message : '',
    dailyBatchEnabled: row.daily_batch_enabled !== false,
    displayName: typeof row.display_name === 'string' ? row.display_name : '投資日誌',
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : '',
  }
}

function check(status: SystemCheck['status'], label: string, detail: string): SystemCheck {
  return { status, label, detail }
}

export default defineEventHandler(async (event): Promise<AdminSystemStatus> => {
  const account = await requireAdmin(event)
  const config = useRuntimeConfig(event)
  const [settingsResult, jobResult] = await Promise.all([
    account.client
      .from('system_settings')
      .select('maintenance_mode, maintenance_message, daily_batch_enabled, display_name, updated_at')
      .eq('id', true)
      .maybeSingle(),
    account.client
      .from('job_runs')
      .select('status, run_date, started_at, finished_at, processed_count, success_count, partial_count, failed_count, error_message')
      .eq('job_name', JOB_NAME)
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  const settings = settingsResult.data ? settingFromRow(settingsResult.data as Record<string, unknown>) : null
  const latest = jobResult.data as Record<string, unknown> | null
  const batchCheck = jobResult.error
    ? check('unavailable', '每日批次', '無法讀取 JobRun')
    : latest
      ? check(latest.status === 'success' ? 'ok' : 'partial', '每日批次', `最近結果：${String(latest.status)}`)
      : check('not_configured', '每日批次', '尚未有批次執行紀錄')
  const taiwanOptional = Boolean(config.fugleApiKey || config.finmindToken)
  const usOptional = Boolean(config.alphaVantageApiKey || config.fredApiKey)

  return {
    checks: {
      database: check('ok', 'Supabase 資料庫', '目前管理請求已成功連線。'),
      google: check('manual', 'Google 登入', '請在 Supabase Auth > Providers 確認已啟用。'),
      batch: batchCheck,
      quotes: check(
        taiwanOptional && usOptional ? 'ok' : 'partial',
        '行情來源設定',
        `台股額外來源${taiwanOptional ? '已設定' : '未設定'}；美股額外來源${usOptional ? '已設定' : '未設定'}，均保留 Yahoo fallback。`,
      ),
      exchangeRate: check('ok', '匯率來源設定', 'Frankfurter（ECB）→ ExchangeRate-API，無需瀏覽器金鑰。'),
      gemini: check(config.geminiApiKey ? 'ok' : 'not_configured', 'Gemini 設定', config.geminiApiKey ? 'API 金鑰已設定。' : '尚未設定 Gemini API 金鑰。'),
    },
    latestJobRun: latest
      ? {
          status: String(latest.status ?? 'unknown'),
          runDate: String(latest.run_date ?? ''),
          startedAt: String(latest.started_at ?? ''),
          finishedAt: typeof latest.finished_at === 'string' ? latest.finished_at : null,
          processedCount: Number(latest.processed_count ?? 0),
          successCount: Number(latest.success_count ?? 0),
          partialCount: Number(latest.partial_count ?? 0),
          failedCount: Number(latest.failed_count ?? 0),
          errorMessage: typeof latest.error_message === 'string' ? latest.error_message : null,
        }
      : null,
    settings,
  }
})
