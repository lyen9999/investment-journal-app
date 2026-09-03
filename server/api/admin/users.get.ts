import { createError } from 'h3'
import { requireAdmin, toAccountSummary, type AccountProfileRow } from '../../utils/account-auth'

export default defineEventHandler(async (event) => {
  const account = await requireAdmin(event)
  const { data, error } = await account.client.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (error) throw createError({ statusCode: 502, statusMessage: '無法讀取帳號清單' })

  // ponytail: 1000 accounts covers this friends-and-family MVP; add cursor pagination before growth.
  const users = data.users
  const { data: profileRows, error: profileError } = await account.client
    .from('account_profiles')
    .select('user_id, role, status, disabled_reason, disabled_at, disabled_by, created_at, updated_at')
    .in('user_id', users.map((user) => user.id))
  if (profileError) throw createError({ statusCode: 503, statusMessage: '無法讀取帳號狀態' })

  const profiles = new Map((profileRows ?? []).map((row) => [row.user_id, row as AccountProfileRow]))
  const missingIds = users.filter((user) => !profiles.has(user.id)).map((user) => user.id)
  if (missingIds.length > 0) {
    const { error: insertError } = await account.client
      .from('account_profiles')
      .upsert(missingIds.map((userId) => ({ user_id: userId })), { onConflict: 'user_id', ignoreDuplicates: true })
    if (insertError) throw createError({ statusCode: 503, statusMessage: '無法補齊帳號狀態' })
    const { data: refreshedRows, error: refreshError } = await account.client
      .from('account_profiles')
      .select('user_id, role, status, disabled_reason, disabled_at, disabled_by, created_at, updated_at')
      .in('user_id', users.map((user) => user.id))
    if (refreshError) throw createError({ statusCode: 503, statusMessage: '無法重新讀取帳號狀態' })
    for (const row of refreshedRows ?? []) profiles.set(row.user_id, row as AccountProfileRow)
  }

  return {
    users: users
      .map((user) => {
        const profile = profiles.get(user.id)
        return profile ? toAccountSummary(user, profile) : null
      })
      .filter((user): user is ReturnType<typeof toAccountSummary> => user !== null),
  }
})
