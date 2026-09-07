import type { SupabaseClient } from '@supabase/supabase-js'
import type { AccountSetting, AccountSummary, AdminMutation, AdminSystemStatus } from '../utils/account'
import { useInvestmentSupabase } from '../utils/supabase'

export function useAccountApi(client: SupabaseClient | null = useInvestmentSupabase()) {
  const supabase = client

  async function request<T>(url: string, options: { method?: 'GET' | 'PATCH' | 'DELETE'; body?: unknown } = {}): Promise<T> {
    if (!supabase) throw new Error('缺少 Supabase 環境變數')
    const { data, error } = await supabase.auth.getSession()
    if (error || !data.session) throw new Error('請先使用 Google 登入')
    return await $fetch<T>(url, {
      ...options,
      headers: { Authorization: `Bearer ${data.session.access_token}` },
    })
  }

  return {
    supabase,
    getAccount: () => request<AccountSummary>('/api/account/me'),
    deleteAccount: () => request<{ deleted: true }>('/api/account', { method: 'DELETE', body: { confirmation: 'DELETE' } }),
    getAdminUsers: () => request<{ users: AccountSummary[] }>('/api/admin/users'),
    updateAdminUser: (userId: string, mutation: AdminMutation) => request(`/api/admin/users/${userId}`, { method: 'PATCH', body: mutation }),
    deleteAdminUser: (userId: string) => request<{ deleted: true; userId: string }>(`/api/admin/users/${userId}`, { method: 'DELETE', body: { confirmation: 'DELETE' } }),
    getAdminSettings: () => request<AccountSetting>('/api/admin/settings'),
    saveAdminSettings: (settings: Partial<AccountSetting>) => request<AccountSetting>('/api/admin/settings', { method: 'PATCH', body: settings }),
    getAdminStatus: () => request<AdminSystemStatus>('/api/admin/status'),
  }
}
