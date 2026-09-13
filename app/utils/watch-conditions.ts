import {
  calculateTechnicalIndicators,
  type TechnicalBar,
} from './technical-analysis.ts'

export type WatchMarket = 'TW' | 'US'
export type WatchTargetType = 'holding' | 'watching'
export type WatchConditionType = 'price_above' | 'price_below' | 'compound'
export type WatchRuleType = 'price' | 'percent_change' | 'indicator'
export type WatchComparator = 'above' | 'below'
export type WatchConnector = 'and' | 'or'
export type WatchIndicator =
  | 'ma20'
  | 'ma60'
  | 'rsi14'
  | 'macd'
  | 'macd_signal'
  | 'bollinger_upper'
  | 'bollinger_lower'
  | 'volume'
export type WatchTriggerMode = 'crossing' | 'currently_met'
export type WatchFrequency = 'once' | 'periodic'
export type WatchEvaluationState = 'normal' | 'attention' | 'undetermined'
export type WatchLifecycleState = 'active' | 'ended'
export type WatchEvaluationEvent = 'none' | 'triggered' | 'ended' | 'undetermined'

export interface WatchRule {
  type: WatchRuleType
  comparator: WatchComparator
  threshold: number
  indicator?: WatchIndicator
  connector?: WatchConnector
}

export interface WatchConditionDraftInput {
  market: unknown
  symbol: unknown
  targetType: unknown
  conditionType?: unknown
  threshold?: unknown
  rules?: unknown
  triggerMode?: unknown
  frequency?: unknown
}

export interface WatchConditionDraft {
  market: WatchMarket
  symbol: string
  targetType: WatchTargetType
  conditionType: WatchConditionType
  threshold: number
  rules: WatchRule[]
  triggerMode: WatchTriggerMode
  frequency: WatchFrequency
}

export interface WatchConditionState extends WatchConditionDraft {
  enabled: boolean
  evaluationState: WatchEvaluationState
  lifecycleState: WatchLifecycleState
  lastValue: number | null
  lastObservation: Array<number | null> | null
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

export interface WatchConditionObservation {
  values?: Array<number | null>
  value?: number
  dataDate: string | null
  evaluatedAt: string
  available?: boolean
}

export interface WatchConditionEvaluation {
  next: WatchConditionState
  event: WatchEvaluationEvent
}

export interface WatchMetricSnapshot {
  price: number | null
  percentChange: number | null
  ma20: number | null
  ma60: number | null
  rsi14: number | null
  macd: number | null
  macdSignal: number | null
  bollingerUpper: number | null
  bollingerLower: number | null
  volume: number | null
}

export function normalizeWatchConditionDraft(
  draft: WatchConditionDraftInput,
): WatchConditionDraft {
  if (draft.market !== 'TW' && draft.market !== 'US') {
    throw new Error('市場無效')
  }
  if (draft.targetType !== 'holding' && draft.targetType !== 'watching') {
    throw new Error('觀察對象類型無效')
  }

  const symbol = typeof draft.symbol === 'string'
    ? draft.symbol.trim().toUpperCase()
    : ''
  if (!/^[A-Z0-9.-]{1,20}$/.test(symbol)) {
    throw new Error('股票代號格式無效')
  }

  const rules = normalizeRules(draft)
  const triggerMode = draft.triggerMode === undefined || draft.triggerMode === null
    ? 'crossing'
    : draft.triggerMode
  const frequency = draft.frequency === undefined || draft.frequency === null
    ? 'periodic'
    : draft.frequency
  if (triggerMode !== 'crossing' && triggerMode !== 'currently_met') {
    throw new Error('判定方式無效')
  }
  if (frequency !== 'once' && frequency !== 'periodic') {
    throw new Error('留意頻率無效')
  }

  const firstRule = rules[0]!
  return {
    market: draft.market,
    symbol,
    targetType: draft.targetType,
    conditionType: rules.length === 1 && firstRule.type === 'price'
      ? `price_${firstRule.comparator}`
      : 'compound',
    threshold: firstRule.threshold,
    rules,
    triggerMode,
    frequency,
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
    definition: {
      version: 1,
      rules: draft.rules,
      triggerMode: draft.triggerMode,
      frequency: draft.frequency,
    },
    trigger_mode: draft.triggerMode,
    frequency: draft.frequency,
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

  const definition = parseDefinition(value.definition)
  const draft = normalizeWatchConditionDraft({
    market: value.market,
    symbol: value.symbol,
    targetType: value.target_type,
    conditionType: value.condition_type,
    threshold: toNumber(value.threshold),
    rules: definition?.rules,
    triggerMode: definition?.triggerMode ?? value.trigger_mode,
    frequency: definition?.frequency ?? value.frequency,
  })
  const enabled = value.enabled
  const evaluationState = value.evaluation_state
  const lifecycleState = value.lifecycle_state
  const lastValue = value.last_value === null ? null : toNumber(value.last_value)
  const lastDataDate = value.last_data_date === null ? null : value.last_data_date
  const triggeredAt = nullableString(value.triggered_at)
  const endedAt = nullableString(value.ended_at)
  const viewedAt = nullableString(value.viewed_at)
  const parsedLastObservation = parseObservationValues(value.last_observation)
  const lastObservation = parsedLastObservation
    ?? (draft.rules.length === 1 && lastValue !== null ? [lastValue] : null)

  if (
    typeof enabled !== 'boolean' ||
    (evaluationState !== 'normal' && evaluationState !== 'attention' && evaluationState !== 'undetermined') ||
    (lifecycleState !== 'active' && lifecycleState !== 'ended') ||
    (lastValue !== null && !Number.isFinite(lastValue)) ||
    (lastDataDate !== null && !isDateOnly(lastDataDate)) ||
    (lastValue === null) !== (lastDataDate === null) ||
    typeof lastDataDate !== 'string' && lastDataDate !== null ||
    (lastObservation !== null && lastObservation.length !== draft.rules.length)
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
    lastObservation,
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
  observation: WatchConditionObservation,
): WatchConditionEvaluation {
  const rules = watchRules(condition)
  const triggerMode = condition.triggerMode ?? 'crossing'
  const frequency = condition.frequency ?? 'periodic'
  if (!observation.evaluatedAt) {
    throw new Error('評估時間不可為空白')
  }
  if (observation.dataDate !== null && !isDateOnly(observation.dataDate)) {
    throw new Error('行情資料日期格式無效')
  }
  if (!condition.enabled) return { next: condition, event: 'none' }
  if (frequency === 'once' && condition.triggeredAt !== null) {
    return { next: condition, event: 'none' }
  }
  if (
    observation.dataDate !== null &&
    condition.lastDataDate !== null &&
    observation.dataDate <= condition.lastDataDate
  ) {
    return { next: condition, event: 'none' }
  }

  const values = observation.values
    ?? (observation.value === undefined ? [] : [observation.value])
  const valid = observation.available !== false &&
    observation.dataDate !== null &&
    values.length === rules.length &&
    values.every((value) => value !== null && Number.isFinite(value))

  if (!valid) {
    const next = {
      ...condition,
      evaluationState: 'undetermined' as const,
    }
    return stateChanged(condition, next)
      ? { next, event: 'undetermined' }
      : { next: condition, event: 'none' }
  }

  const currentValues = values as number[]
  const currentMet = evaluateRules(rules, currentValues)
  const previousValues = condition.lastObservation
    ?? (rules.length === 1 && condition.lastValue !== null ? [condition.lastValue] : null)
  const previousMet = previousValues && previousValues.length === rules.length
    ? evaluateRules(rules, previousValues as number[])
    : null
  const nextBase: WatchConditionState = {
    ...condition,
    lastValue: currentValues[0] ?? null,
    lastObservation: currentValues,
    lastDataDate: observation.dataDate,
  }

  if (triggerMode === 'crossing' && previousMet === null) {
    const next = {
      ...nextBase,
      evaluationState: 'undetermined' as const,
      lifecycleState: 'active' as const,
    }
    return stateChanged(condition, next)
      ? { next, event: 'none' }
      : { next: condition, event: 'none' }
  }

  const crossedIntoCondition = currentMet && (
    triggerMode === 'currently_met'
      ? previousMet !== true
      : previousMet === false
  )

  if (crossedIntoCondition) {
    const next: WatchConditionState = {
      ...nextBase,
      evaluationState: 'attention',
      lifecycleState: frequency === 'once' ? 'ended' : 'active',
      triggeredAt: observation.evaluatedAt,
      endedAt: frequency === 'once' ? observation.evaluatedAt : null,
      viewedAt: null,
    }
    return { next, event: 'triggered' }
  }

  if (previousMet === true && !currentMet) {
    const next: WatchConditionState = {
      ...nextBase,
      evaluationState: 'normal',
      lifecycleState: 'ended',
      endedAt: observation.evaluatedAt,
    }
    return { next, event: 'ended' }
  }

  const next: WatchConditionState = {
    ...nextBase,
    evaluationState: currentMet ? condition.evaluationState : 'normal',
    lifecycleState: condition.lifecycleState,
  }
  return stateChanged(condition, next)
    ? { next, event: 'none' }
    : { next: condition, event: 'none' }
}

export function needsTechnicalData(condition: Pick<WatchConditionState, 'rules'>): boolean {
  return condition.rules.some((rule) => rule.type !== 'price')
}

export function calculateWatchMetrics(bars: TechnicalBar[]): WatchMetricSnapshot | null {
  const sorted = [...bars].sort((left, right) => left.date.localeCompare(right.date))
  const latest = sorted[sorted.length - 1]
  if (!latest) return null

  const previous = sorted[sorted.length - 2]
  const indicators = calculateTechnicalIndicators(sorted)
  const index = sorted.length - 1
  return {
    price: latest.close,
    percentChange: previous && previous.close > 0
      ? ((latest.close - previous.close) / previous.close) * 100
      : null,
    ma20: indicators.ma20[index] ?? null,
    ma60: indicators.ma60[index] ?? null,
    rsi14: indicators.rsi[index] ?? null,
    macd: indicators.macd.macd[index] ?? null,
    macdSignal: indicators.macd.signal[index] ?? null,
    bollingerUpper: indicators.bollinger.upper[index] ?? null,
    bollingerLower: indicators.bollinger.lower[index] ?? null,
    volume: latest.volume,
  }
}

export function valuesForWatchRules(
  rules: WatchRule[],
  metrics: WatchMetricSnapshot,
): Array<number | null> {
  return rules.map((rule) => {
    if (rule.type === 'price') return metrics.price
    if (rule.type === 'percent_change') return metrics.percentChange
    if (rule.indicator === 'ma20') return metrics.ma20
    if (rule.indicator === 'ma60') return metrics.ma60
    if (rule.indicator === 'rsi14') return metrics.rsi14
    if (rule.indicator === 'macd') return metrics.macd
    if (rule.indicator === 'macd_signal') return metrics.macdSignal
    if (rule.indicator === 'bollinger_upper') return metrics.bollingerUpper
    if (rule.indicator === 'bollinger_lower') return metrics.bollingerLower
    return metrics.volume
  })
}

export function describeWatchCondition(
  condition: Pick<WatchConditionDraft, 'market' | 'rules' | 'triggerMode' | 'frequency'>,
): string {
  const clauses = condition.rules.map((rule, index) => {
    const connector = index === 0 ? '' : `${rule.connector === 'or' ? '或' : '且'} `
    return `${connector}${describeWatchRule(rule, condition.market)}`
  })
  const trigger = condition.triggerMode === 'crossing' ? '剛穿越' : '目前成立'
  const frequency = condition.frequency === 'once'
    ? '單次留意'
    : '週期性留意（重新穿越再提醒）'
  return `當${clauses.join(' ')}時，${trigger}會提醒你（${frequency}）。`
}

function describeWatchRule(rule: WatchRule, market: WatchMarket): string {
  const comparator = rule.comparator === 'above' ? '高於' : '低於'
  if (rule.type === 'price') return `價格${comparator} ${formatMoney(rule.threshold, market)}`
  if (rule.type === 'percent_change') return `漲跌幅${comparator} ${formatPercent(rule.threshold)}`
  return `${indicatorLabel(rule.indicator!)} ${comparator} ${formatIndicatorThreshold(rule.indicator!, rule.threshold, market)}`
}

function normalizeRules(draft: WatchConditionDraftInput): WatchRule[] {
  const rawRules = Array.isArray(draft.rules)
    ? draft.rules
    : [{
        type: 'price',
        comparator: draft.conditionType === 'price_above' ? 'above' : 'below',
        threshold: draft.threshold,
      }]
  if (rawRules.length < 1 || rawRules.length > 3) {
    throw new Error('最多只能設定三組條件')
  }

  return rawRules.map((value, index) => {
    if (!isRecord(value)) throw new Error('留意條件格式無效')
    const type = value.type
    const comparator = value.comparator
    const threshold = toNumber(value.threshold)
    if (type !== 'price' && type !== 'percent_change' && type !== 'indicator') {
      throw new Error('留意條件類型無效')
    }
    if (comparator !== 'above' && comparator !== 'below') {
      throw new Error('留意條件方向無效')
    }
    if (!Number.isFinite(threshold)) throw new Error('留意門檻必須是有效數字')
    if (type === 'price' && threshold <= 0) throw new Error('留意價格必須大於 0')
    if (type === 'percent_change' && (threshold < -100 || threshold > 100)) {
      throw new Error('漲跌幅門檻請填 -100 至 100')
    }
    const indicator = value.indicator
    if (type === 'indicator' && !isIndicator(indicator)) {
      throw new Error('技術指標無效')
    }
    if (indicator === 'rsi14' && (threshold < 0 || threshold > 100)) {
      throw new Error('RSI14 門檻請填 0 至 100')
    }
    if (indicator === 'volume' && threshold < 0) {
      throw new Error('成交量門檻不可小於 0')
    }
    const connector = index === 0 ? undefined : value.connector ?? 'and'
    if (connector !== undefined && connector !== 'and' && connector !== 'or') {
      throw new Error('條件連接方式無效')
    }
    return {
      type,
      comparator,
      threshold,
      ...(type === 'indicator' ? { indicator } : {}),
      ...(connector ? { connector } : {}),
    }
  })
}

function evaluateRules(rules: WatchRule[], values: number[]): boolean {
  let result = compareRule(rules[0]!, values[0]!)
  for (let index = 1; index < rules.length; index += 1) {
    const next = compareRule(rules[index]!, values[index]!)
    result = rules[index]!.connector === 'or' ? result || next : result && next
  }
  return result
}

function watchRules(condition: {
  rules?: WatchRule[]
  conditionType?: unknown
  threshold?: number
}): WatchRule[] {
  if (Array.isArray(condition.rules) && condition.rules.length > 0) return condition.rules
  return [{
    type: 'price',
    comparator: condition.conditionType === 'price_above' ? 'above' : 'below',
    threshold: Number(condition.threshold),
  }]
}

function compareRule(rule: WatchRule, value: number): boolean {
  return rule.comparator === 'above' ? value > rule.threshold : value < rule.threshold
}

function stateChanged(left: WatchConditionState, right: WatchConditionState): boolean {
  return left.evaluationState !== right.evaluationState ||
    left.lifecycleState !== right.lifecycleState ||
    left.lastValue !== right.lastValue ||
    left.lastDataDate !== right.lastDataDate ||
    left.triggeredAt !== right.triggeredAt ||
    left.endedAt !== right.endedAt ||
    left.viewedAt !== right.viewedAt ||
    JSON.stringify(left.lastObservation) !== JSON.stringify(right.lastObservation)
}

function parseDefinition(value: unknown): {
  rules?: unknown
  triggerMode?: unknown
  frequency?: unknown
} | null {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return null
    }
  }
  return isRecord(value) ? value : null
}

function parseObservationValues(value: unknown): Array<number | null> | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      throw new Error('雲端需要留意資料格式無效')
    }
  }
  if (!Array.isArray(value)) throw new Error('雲端需要留意資料格式無效')
  const values = value.map((item) => item === null ? null : toNumber(item))
  if (!values.every((item) => item === null || Number.isFinite(item))) {
    throw new Error('雲端需要留意資料格式無效')
  }
  return values
}

function indicatorLabel(indicator: WatchIndicator): string {
  return {
    ma20: 'MA20',
    ma60: 'MA60',
    rsi14: 'RSI14',
    macd: 'MACD',
    macd_signal: 'MACD Signal',
    bollinger_upper: '布林上軌',
    bollinger_lower: '布林下軌',
    volume: '成交量',
  }[indicator]
}

function formatMoney(value: number, market: WatchMarket): string {
  return `${market === 'TW' ? 'NT$' : 'US$'} ${value.toLocaleString('en-US', { maximumFractionDigits: 4 })}`
}

function formatPercent(value: number): string {
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`
}

function formatIndicatorThreshold(indicator: WatchIndicator, value: number, market: WatchMarket): string {
  return indicator === 'rsi14' || indicator === 'volume' || indicator === 'macd' || indicator === 'macd_signal'
    ? value.toLocaleString('en-US', { maximumFractionDigits: 2 })
    : formatMoney(value, market)
}

function isIndicator(value: unknown): value is WatchIndicator {
  return value === 'ma20' || value === 'ma60' || value === 'rsi14' || value === 'macd' ||
    value === 'macd_signal' || value === 'bollinger_upper' || value === 'bollinger_lower' || value === 'volume'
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
