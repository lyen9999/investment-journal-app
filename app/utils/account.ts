export type AccountRole = 'user' | 'admin'
export type AccountStatus = 'active' | 'disabled'
export type AdminMutationAction = 'disable' | 'enable' | 'role'

export interface AccountSummary {
  id: string
  email: string
  name: string
  avatarUrl: string | null
  role: AccountRole
  status: AccountStatus
  createdAt: string
  lastSignInAt: string | null
  disabledReason: string | null
  disabledAt: string | null
}

export interface AccountSetting {
  maintenanceMode: boolean
  maintenanceMessage: string
  dailyBatchEnabled: boolean
  displayName: string
  updatedAt: string
}

export type SystemCheckStatus = 'ok' | 'partial' | 'not_configured' | 'manual' | 'unavailable'

export interface SystemCheck {
  status: SystemCheckStatus
  label: string
  detail: string
}

export interface AdminSystemStatus {
  checks: {
    database: SystemCheck
    google: SystemCheck
    batch: SystemCheck
    quotes: SystemCheck
    exchangeRate: SystemCheck
    gemini: SystemCheck
  }
  latestJobRun: {
    status: string
    runDate: string
    startedAt: string
    finishedAt: string | null
    processedCount: number
    successCount: number
    partialCount: number
    failedCount: number
    errorMessage: string | null
  } | null
  settings: AccountSetting | null
}

export interface AdminMutation {
  action: AdminMutationAction
  reason?: string
  role?: AccountRole
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export function parseAdminMutation(value: unknown): AdminMutation | null {
  if (typeof value !== 'object' || value === null) return null
  const body = value as Record<string, unknown>
  const action = body.action
  if (action === 'disable') {
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    return reason && reason.length <= 500 ? { action, reason } : null
  }
  if (action === 'enable') return { action }
  if (action === 'role' && (body.role === 'user' || body.role === 'admin')) {
    return { action, role: body.role }
  }
  return null
}

export function hasDeleteConfirmation(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  return (value as Record<string, unknown>).confirmation === 'DELETE'
}
