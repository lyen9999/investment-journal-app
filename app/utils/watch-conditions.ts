export type WatchMarket = 'TW' | 'US'
export type WatchTargetType = 'holding' | 'watching'
export type WatchConditionType = 'price_above' | 'price_below'
export type WatchEvaluationState = 'normal' | 'attention'
export type WatchLifecycleState = 'active' | 'ended'
export type WatchEvaluationEvent = 'none' | 'triggered' | 'ended'

export interface WatchConditionDraft {
  market: WatchMarket
  symbol: string
  targetType: WatchTargetType
  conditionType: WatchConditionType
  threshold: number
}

export interface WatchConditionState extends WatchConditionDraft {
  enabled: boolean
  evaluationState: WatchEvaluationState
  lifecycleState: WatchLifecycleState
  lastValue: number | null
  lastDataDate: string | null
  triggeredAt: string | null
  endedAt: string | null
  viewedAt: string | null
}

export interface WatchCondition extends WatchConditionState {
  id: string
  createdAt: string
  updatedAt: string
}

export interface WatchPriceObservation {
  value: number
  dataDate: string
  evaluatedAt: string
}

export interface WatchConditionEvaluation {
  next: WatchConditionState
  event: WatchEvaluationEvent
}

export function normalizeWatchConditionDraft(
  draft: {
    market: unknown
    symbol: unknown
    targetType: unknown
    conditionType: unknown
    threshold: unknown
  },
): WatchConditionDraft {
  if (draft.market !== 'TW' && draft.market !== 'US') {
    throw new Error('市場無效')
  }
  if (draft.targetType !== 'holding' && draft.targetType !== 'watching') {
    throw new Error('觀察對象類型無效')
  }
  if (
    draft.conditionType !== 'price_above' &&
    draft.conditionType !== 'price_below'
  ) {
    throw new Error('留意條件無效')
  }

  const symbol = typeof draft.symbol === 'string'
    ? draft.symbol.trim().toUpperCase()
    : ''
  if (!/^[A-Z0-9.-]{1,20}$/.test(symbol)) {
    throw new Error('股票代號格式無效')
  }
  if (
    typeof draft.threshold !== 'number' ||
    !Number.isFinite(draft.threshold) ||
    draft.threshold <= 0
  ) {
    throw new Error('留意價格必須大於 0')
  }

  return {
    market: draft.market,
    symbol,
    targetType: draft.targetType,
    conditionType: draft.conditionType,
    threshold: draft.threshold,
  }
}

export function toWatchConditionInsertFields(
  draft: WatchConditionDraft,
  userId: string,
) {
  return {
    user_id: userId,
    market: draft.market,
    symbol: draft.symbol,
    target_type: draft.targetType,
    condition_type: draft.conditionType,
    threshold: draft.threshold,
  }
}

export function parseWatchConditionRow(value: unknown): WatchCondition {
  if (!isRecord(value)) throw new Error('雲端需要留意資料格式無效')

  if (
    typeof value.id !== 'string' ||
    typeof value.created_at !== 'string' ||
    typeof value.updated_at !== 'string'
  ) {
    throw new Error('雲端需要留意資料格式無效')
  }

  const draft = normalizeWatchConditionDraft({
    market: value.market,
    symbol: value.symbol,
    targetType: value.target_type,
    conditionType: value.condition_type,
    threshold: toNumber(value.threshold),
  })
  const enabled = value.enabled
  const evaluationState = value.evaluation_state
  const lifecycleState = value.lifecycle_state
  const lastValue = value.last_value === null ? null : toNumber(value.last_value)
  const lastDataDate = value.last_data_date === null ? null : value.last_data_date
  const triggeredAt = nullableString(value.triggered_at)
  const endedAt = nullableString(value.ended_at)
  const viewedAt = nullableString(value.viewed_at)

  if (
    typeof enabled !== 'boolean' ||
    (evaluationState !== 'normal' && evaluationState !== 'attention') ||
    (lifecycleState !== 'active' && lifecycleState !== 'ended') ||
    (lastValue !== null && (!Number.isFinite(lastValue) || lastValue <= 0)) ||
    (lastDataDate !== null && !isDateOnly(lastDataDate)) ||
    (lastValue === null) !== (lastDataDate === null) ||
    typeof lastDataDate !== 'string' && lastDataDate !== null
  ) {
    throw new Error('雲端需要留意資料格式無效')
  }

  return {
    id: value.id,
    ...draft,
    enabled,
    evaluationState,
    lifecycleState,
    lastValue,
    lastDataDate,
    triggeredAt,
    endedAt,
    viewedAt,
    createdAt: value.created_at,
    updatedAt: value.updated_at,
  }
}

export function evaluateWatchCondition(
  condition: WatchConditionState,
  observation: WatchPriceObservation,
): WatchConditionEvaluation {
  if (!Number.isFinite(observation.value) || observation.value <= 0) {
    throw new Error('觀察價格必須大於 0')
  }
  if (!isDateOnly(observation.dataDate)) {
    throw new Error('行情資料日期格式無效')
  }
  if (!observation.evaluatedAt) {
    throw new Error('評估時間不可為空白')
  }
  if (!condition.enabled) return { next: condition, event: 'none' }

  if (
    condition.lastDataDate !== null &&
    observation.dataDate <= condition.lastDataDate
  ) {
    return { next: condition, event: 'none' }
  }

  const next: WatchConditionState = {
    ...condition,
    lastValue: observation.value,
    lastDataDate: observation.dataDate,
  }

  if (condition.lastValue === null) {
    return { next, event: 'none' }
  }

  const wasMet = meetsCondition(condition.conditionType, condition.lastValue, condition.threshold)
  const isMet = meetsCondition(condition.conditionType, observation.value, condition.threshold)

  if (!wasMet && isMet) {
    return {
      next: {
        ...next,
        evaluationState: 'attention',
        lifecycleState: 'active',
        triggeredAt: observation.evaluatedAt,
        endedAt: null,
        viewedAt: null,
      },
      event: 'triggered',
    }
  }

  if (wasMet && !isMet) {
    return {
      next: {
        ...next,
        evaluationState: 'normal',
        lifecycleState: 'ended',
        endedAt: observation.evaluatedAt,
      },
      event: 'ended',
    }
  }

  return {
    next: {
      ...next,
      evaluationState: isMet ? condition.evaluationState : 'normal',
      lifecycleState: condition.lifecycleState,
    },
    event: 'none',
  }
}

function meetsCondition(
  conditionType: WatchConditionType,
  value: number,
  threshold: number,
): boolean {
  return conditionType === 'price_above'
    ? value > threshold
    : value < threshold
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

function nullableString(value: unknown): string | null {
  if (value === null) return null
  if (typeof value !== 'string' || !value) throw new Error('雲端需要留意資料格式無效')
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
