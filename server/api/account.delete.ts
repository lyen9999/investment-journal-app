import { createError, readBody } from 'h3'
import { hasDeleteConfirmation } from '../../app/utils/account'
import { countActiveAdmins, recordAdminAudit, requireAccount } from '../utils/account-auth'

export default defineEventHandler(async (event) => {
  const account = await requireAccount(event, { allowDisabled: true })
  if (!hasDeleteConfirmation(await readBody<unknown>(event))) {
    throw createError({ statusCode: 400, statusMessage: '請輸入 DELETE 並再次確認' })
  }
  if (account.profile.role === 'admin' && account.profile.status === 'active' && await countActiveAdmins(account.client) <= 1) {
    throw createError({ statusCode: 409, statusMessage: '你是最後一位啟用中的管理者，請先交接管理者權限' })
  }

  await recordAdminAudit(account.client, {
    actorUserId: account.user.id,
    targetUserId: account.user.id,
    action: 'delete',
    reason: '使用者自行刪除帳號',
    details: { outcome: 'requested', source: 'self-service' },
  })

  const { error } = await account.client.auth.admin.deleteUser(account.user.id)
  if (error) throw createError({ statusCode: 502, statusMessage: '帳號刪除失敗，個人資料尚未確認清除' })
  return { deleted: true }
})
