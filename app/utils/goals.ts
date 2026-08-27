export interface GoalDraft {
  name: string
  targetAmount: number
  currentAmount: number
  targetDate: string
}

export interface Goal extends GoalDraft {
  id: string
  createdAt: string
  updatedAt: string
}

export function normalizeGoalDraft(draft: GoalDraft): GoalDraft {
  const name = typeof draft.name === 'string' ? draft.name.trim() : ''
  if (!name) throw new Error('目標名稱不可為空白')
  if (name.length > 120) throw new Error('目標名稱不可超過 120 字')
  if (!Number.isFinite(draft.targetAmount) || draft.targetAmount <= 0) {
    throw new Error('目標金額必須大於 0')
  }
  if (!Number.isFinite(draft.currentAmount) || draft.currentAmount < 0) {
    throw new Error('目前累積金額不可小於 0')
  }
  if (!isDateOnly(draft.targetDate)) {
    throw new Error('請填寫有效的目標日期')
  }

  return {
    name,
    targetAmount: draft.targetAmount,
    currentAmount: draft.currentAmount,
    targetDate: draft.targetDate,
  }
}

export function parseGoalRow(value: unknown): Goal {
  if (!isRecord(value)) throw new Error('雲端生活目標資料格式無效')

  if (
    typeof value.id !== 'string' ||
    typeof value.created_at !== 'string' ||
    typeof value.updated_at !== 'string'
  ) {
    throw new Error('雲端生活目標資料格式無效')
  }

  const draft = normalizeGoalDraft({
    name: typeof value.name === 'string' ? value.name : '',
    targetAmount: toNumber(value.target_amount),
    currentAmount: toNumber(value.current_amount),
    targetDate: typeof value.target_date === 'string' ? value.target_date : '',
  })

  return {
    id: value.id,
    ...draft,
    createdAt: value.created_at,
    updatedAt: value.updated_at,
  }
}

export function calculateGoalProgress(
  goal: Pick<Goal, 'targetAmount' | 'currentAmount'>,
): number {
  if (!Number.isFinite(goal.targetAmount) || goal.targetAmount <= 0) return 0
  if (!Number.isFinite(goal.currentAmount) || goal.currentAmount <= 0) return 0
  return Math.min(goal.currentAmount / goal.targetAmount, 1)
}

export function calculateGoalRemaining(
  goal: Pick<Goal, 'targetAmount' | 'currentAmount'>,
): number {
  return Math.max(goal.targetAmount - goal.currentAmount, 0)
}

function isDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false

  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

function toNumber(value: unknown): number {
  return typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
