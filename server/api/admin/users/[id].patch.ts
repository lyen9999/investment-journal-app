import { createError, getRouterParam, readBody } from 'h3'
import { isUuid, parseAdminMutation } from '../../../../app/utils/account'
import {
  countActiveAdmins,
  getAccountProfile,
  recordAdminAudit,
  requireAdmin,
  ACCOUNT_PROFILE_FIELDS,
} from '../../../utils/account-auth'

export default defineEventHandler(async (event) => {
  const account = await requireAdmin(event)
  const targetId = getRouterParam(event, 'id')
  if (!isUuid(targetId)) throw createError({ statusCode: 400, statusMessage: '帳號識別碼格式無效' })
  if (targetId === account.user.id) {
    throw createError({ statusCode: 409, statusMessage: '管理者不能在帳號清單變更自己的狀態或角色' })
  }

  const mutation = parseAdminMutation(await readBody<unknown>(event))
  if (!mutation) throw createError({ statusCode: 400, statusMessage: '帳號變更資料格式無效' })

  const target = await getAccountProfile(account.client, targetId)
  if (!target) throw createError({ statusCode: 404, statusMessage: '找不到這個帳號' })

  const removesActiveAdmin = target.role === 'admin' && target.status === 'active' && (
    mutation.action === 'disable' || (mutation.action === 'role' && mutation.role === 'user')
  )
  if (removesActiveAdmin && await countActiveAdmins(account.client) <= 1) {
    throw createError({ statusCode: 409, statusMessage: '不能移除最後一位啟用中的管理者' })
  }

  const now = new Date().toISOString()
  const update = mutation.action === 'disable'
    ? { status: 'disabled', disabled_reason: mutation.reason ?? null, disabled_at: now, disabled_by: account.user.id, updated_at: now }
    : mutation.action === 'enable'
      ? { status: 'active', disabled_reason: null, disabled_at: null, disabled_by: null, updated_at: now }
      : { role: mutation.role, updated_at: now }

  const { data: updated, error } = await account.client
    .from('account_profiles')
    .update(update)
    .eq('user_id', targetId)
    .select(ACCOUNT_PROFILE_FIELDS)
    .single()
  if (error) {
    if (error.message.includes('last active admin')) {
      throw createError({ statusCode: 409, statusMessage: '不能移除最後一位啟用中的管理者' })
    }
    throw createError({ statusCode: 502, statusMessage: '帳號變更失敗' })
  }

  await recordAdminAudit(account.client, {
    actorUserId: account.user.id,
    targetUserId: targetId,
    action: mutation.action === 'role' ? 'role_change' : mutation.action,
    reason: mutation.reason ?? null,
    details: {
      fromStatus: target.status,
      toStatus: updated.status,
      fromRole: target.role,
      toRole: updated.role,
    },
  })

  return { userId: targetId, action: mutation.action, status: updated.status, role: updated.role }
})
