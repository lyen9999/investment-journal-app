import { createError } from 'h3'
import type { AccountSetting } from '../../../app/utils/account'
import { requireAdmin } from '../../utils/account-auth'

function toSetting(row: Record<string, unknown>): AccountSetting {
  return {
    maintenanceMode: row.maintenance_mode === true,
    maintenanceMessage: typeof row.maintenance_message === 'string' ? row.maintenance_message : '',
    dailyBatchEnabled: row.daily_batch_enabled !== false,
    displayName: typeof row.display_name === 'string' ? row.display_name : '投資日誌',
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : '',
  }
}

export default defineEventHandler(async (event) => {
  const account = await requireAdmin(event)
  const { data, error } = await account.client
    .from('system_settings')
    .select('maintenance_mode, maintenance_message, daily_batch_enabled, display_name, updated_at')
    .eq('id', true)
    .maybeSingle()
  if (error) throw createError({ statusCode: 503, statusMessage: '無法讀取系統設定' })
  if (!data) throw createError({ statusCode: 503, statusMessage: '系統設定尚未初始化，請先執行最新的 Supabase 設定 SQL' })
  return toSetting(data as Record<string, unknown>)
})
