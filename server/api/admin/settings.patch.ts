import { createError, readBody } from 'h3'
import type { AccountSetting } from '../../../app/utils/account'
import { recordAdminAudit, requireAdmin } from '../../utils/account-auth'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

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
  const body = await readBody<unknown>(event)
  if (!isRecord(body)) throw createError({ statusCode: 400, statusMessage: '系統設定格式無效' })

  const changes: Record<string, boolean | string> = {}
  if ('maintenanceMode' in body) {
    if (typeof body.maintenanceMode !== 'boolean') throw createError({ statusCode: 400, statusMessage: '維護模式格式無效' })
    changes.maintenance_mode = body.maintenanceMode
  }
  if ('maintenanceMessage' in body) {
    if (typeof body.maintenanceMessage !== 'string' || body.maintenanceMessage.length > 300) {
      throw createError({ statusCode: 400, statusMessage: '維護提示不可超過 300 字' })
    }
    changes.maintenance_message = body.maintenanceMessage.trim()
  }
  if ('dailyBatchEnabled' in body) {
    if (typeof body.dailyBatchEnabled !== 'boolean') throw createError({ statusCode: 400, statusMessage: '每日批次設定格式無效' })
    changes.daily_batch_enabled = body.dailyBatchEnabled
  }
  if ('displayName' in body) {
    if (typeof body.displayName !== 'string' || !body.displayName.trim() || body.displayName.length > 80) {
      throw createError({ statusCode: 400, statusMessage: '系統顯示名稱需為 1 到 80 字' })
    }
    changes.display_name = body.displayName.trim()
  }
  if (Object.keys(changes).length === 0) throw createError({ statusCode: 400, statusMessage: '沒有可更新的系統設定' })

  const now = new Date().toISOString()
  const { data, error } = await account.client
    .from('system_settings')
    .upsert({ id: true, ...changes, updated_by: account.user.id, updated_at: now }, { onConflict: 'id' })
    .select('maintenance_mode, maintenance_message, daily_batch_enabled, display_name, updated_at')
    .single()
  if (error) throw createError({ statusCode: 502, statusMessage: '系統設定保存失敗' })

  await recordAdminAudit(account.client, {
    actorUserId: account.user.id,
    action: 'settings_change',
    details: { changedFields: Object.keys(changes) },
  })
  return toSetting(data as Record<string, unknown>)
})
