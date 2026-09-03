import { createError, getHeader, type H3Event } from 'h3'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { AccountRole, AccountStatus, AccountSummary } from '../../app/utils/account'
import { createMarketDatabaseClient } from './market-background'

export const ACCOUNT_PROFILE_FIELDS = 'user_id, role, status, disabled_reason, disabled_at, disabled_by, created_at, updated_at'

export interface AccountProfileRow {
  user_id: string
  role: AccountRole
  status: AccountStatus
  disabled_reason: string | null
  disabled_at: string | null
  disabled_by: string | null
  created_at: string
  updated_at: string
}

export interface AuthenticatedAccount {
  client: SupabaseClient
  user: User
  profile: AccountProfileRow
}

function accessToken(event: H3Event): string {
  const header = getHeader(event, 'authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  if (!match) throw createError({ statusCode: 401, statusMessage: '請先登入' })
  return match[1]
}

export async function requireAccount(
  event: H3Event,
  options: { allowDisabled?: boolean } = {},
): Promise<AuthenticatedAccount> {
  const token = accessToken(event)
  const client = createMarketDatabaseClient(event, true)
  if (!client) {
    throw createError({ statusCode: 503, statusMessage: '尚未設定 Supabase server key' })
  }

  const { data, error } = await client.auth.getUser(token)
  if (error || !data.user) {
    throw createError({ statusCode: 401, statusMessage: '登入狀態無效，請重新登入' })
  }

  const profileResult = await client
    .from('account_profiles')
    .select(ACCOUNT_PROFILE_FIELDS)
    .eq('user_id', data.user.id)
    .maybeSingle()
  if (profileResult.error) {
    throw createError({ statusCode: 503, statusMessage: '帳號資料表尚未準備好，請先執行最新的 Supabase 設定 SQL' })
  }
  if (!profileResult.data) {
    throw createError({ statusCode: 403, statusMessage: '帳號資料尚未初始化，請稍後再試' })
  }

  const profile = profileResult.data as AccountProfileRow
  if (!options.allowDisabled && profile.status !== 'active') {
    throw createError({ statusCode: 403, statusMessage: '此帳號目前已停用，請聯絡管理者' })
  }

  return { client, user: data.user, profile }
}

export async function requireAdmin(event: H3Event): Promise<AuthenticatedAccount> {
  const account = await requireAccount(event)
  if (account.profile.role !== 'admin') {
    throw createError({ statusCode: 403, statusMessage: '你沒有管理者權限' })
  }
  return account
}

export async function getAccountProfile(
  client: SupabaseClient,
  userId: string,
): Promise<AccountProfileRow | null> {
  const { data, error } = await client
    .from('account_profiles')
    .select(ACCOUNT_PROFILE_FIELDS)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return data as AccountProfileRow | null
}

export async function countActiveAdmins(client: SupabaseClient): Promise<number> {
  // ponytail: this small friends-and-family account list is read directly; add a locked RPC if concurrency ever matters.
  const { data, error } = await client
    .from('account_profiles')
    .select('user_id')
    .eq('role', 'admin')
    .eq('status', 'active')
  if (error) throw error
  return data?.length ?? 0
}

export async function recordAdminAudit(
  client: SupabaseClient,
  input: {
    actorUserId: string
    targetUserId?: string | null
    action: 'disable' | 'enable' | 'delete' | 'role_change' | 'settings_change'
    reason?: string | null
    details?: Record<string, unknown>
  },
): Promise<void> {
  const { error } = await client.from('admin_audit_logs').insert({
    actor_user_id: input.actorUserId,
    target_user_id: input.targetUserId ?? null,
    action: input.action,
    reason: input.reason ?? null,
    details: input.details ?? {},
  })
  if (error) throw error
}

function metadataText(user: User, keys: string[]): string {
  const metadata = user.user_metadata as Record<string, unknown> | undefined
  for (const key of keys) {
    if (typeof metadata?.[key] === 'string' && metadata[key].trim()) return metadata[key].trim().slice(0, 120)
  }
  return user.email ?? 'Google 使用者'
}

function metadataUrl(user: User): string | null {
  const metadata = user.user_metadata as Record<string, unknown> | undefined
  const value = metadata?.avatar_url ?? metadata?.picture
  return typeof value === 'string' && /^https?:\/\//i.test(value) ? value.slice(0, 500) : null
}

export function toAccountSummary(user: User, profile: AccountProfileRow): AccountSummary {
  return {
    id: user.id,
    email: user.email ?? '',
    name: metadataText(user, ['full_name', 'name']),
    avatarUrl: metadataUrl(user),
    role: profile.role,
    status: profile.status,
    createdAt: user.created_at,
    lastSignInAt: user.last_sign_in_at ?? null,
    disabledReason: profile.disabled_reason,
    disabledAt: profile.disabled_at,
  }
}
