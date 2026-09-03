import { createError, getRouterParam, readBody } from 'h3'
import { hasDeleteConfirmation, isUuid } from '../../../../app/utils/account'
import { countActiveAdmins, getAccountProfile, recordAdminAudit, requireAdmin } from '../../../utils/account-auth'

export default defineEventHandler(async (event) => {
  const account = await requireAdmin(event)
  const targetId = getRouterParam(event, 'id')
  if (!isUuid(targetId)) throw createError({ statusCode: 400, statusMessage: '帳號識別碼格式無效' })
  if (targetId === account.user.id) {
    throw createError({ statusCode: 409, statusMessage: '請從帳號頁刪除自己的帳號' })
  }
  if (!hasDeleteConfirmation(await readBody<unknown>(event))) {
    throw createError({ statusCode: 400, statusMessage: '請輸入 DELETE 並再次確認' })
  }

  const target = await getAccountProfile(account.client, targetId)
  if (!target) throw createError({ statusCode: 404, statusMessage: '找不到這個帳號' })
  if (target.role === 'admin' && target.status === 'active' && await countActiveAdmins(account.client) <= 1) {
    throw createError({ statusCode: 409, statusMessage: '不能刪除最後一位啟用中的管理者' })
  }

  await recordAdminAudit(account.client, {
    actorUserId: account.user.id,
    targetUserId: targetId,
    action: 'delete',
    reason: '管理者刪除帳號',
    details: { outcome: 'requested' },
  })

  const { error } = await account.client.auth.admin.deleteUser(targetId)
  if (error) throw createError({ statusCode: 502, statusMessage: '帳號刪除失敗，個人資料尚未確認清除' })
  return { deleted: true, userId: targetId }
})
