import { isUuid } from './account.ts'
import { parseTodayConclusionDetails } from './ai-conclusion.ts'
import { parseAssetSnapshotRow } from './asset-snapshots.ts'
import type { ExportBundle, ExportRow } from './data-export.ts'
import { normalizeGoalDraft } from './goals.ts'
import { dateInTaipei, parsePortfolioState, replayTrades, validateInitialDate, type CashDividend, type CorporateEvent, type TransactionRecord } from './portfolio.ts'
import { normalizeStockSelection } from './stock-detail.ts'
import { parseWatchConditionRow } from './watch-conditions.ts'

export interface ImportPreview {
  hasPortfolio: boolean
  holdingCount: number
  tradeCount: number
  activeTradeCount: number
  cashDividendCount: number
  corporateEventCount: number
  baselineVersionCount: number
  ledgerSnapshotCount: number
  goalCount: number
  watchConditionCount: number
  snapshotCount: number
  dailyStatusCount: number
  conclusionCount: number
  journalCount: number
}

export interface ParsedImportBackup {
  bundle: ExportBundle
  preview: ImportPreview
}

const tradeStatuses = new Set(['active', 'superseded', 'voided'])
const eventTypes = new Set(['baseline_set', 'baseline_corrected', 'trade_created', 'trade_edited', 'trade_voided', 'trade_restored', 'cash_dividend_created', 'cash_dividend_edited', 'cash_dividend_voided', 'cash_dividend_restored', 'corporate_event_created', 'corporate_event_edited', 'corporate_event_voided', 'corporate_event_restored'])
const dataStatusValues = new Set(['pending', 'success', 'partial', 'failed', 'skipped'])

export function parseImportBackup(
  value: unknown,
  currentUserId: string,
  now = new Date(),
): ParsedImportBackup {
  if (!isUuid(currentUserId) || !isRecord(value) || value.format !== 'investment-journal-backup' || value.version !== 1) {
    throw new Error('備份格式無法辨識，請選擇由本工具匯出的 JSON。')
  }
  if (value.userId !== currentUserId) throw new Error('這份備份不是目前帳號產生的資料。')

  const data = requireRecord(value.data, '備份資料')
  const portfolio = data.portfolio === null ? null : requireRecord(data.portfolio, '投資組合')
  const trades = requireRows(data.trades, '交易')
  const cashDividends = requireRows(data.cashDividends ?? [], '現金股利')
  const corporateEvents = requireRows(data.corporateEvents ?? [], '企業事件')
  const baselines = requireRows(data.portfolioBaselineVersions, '起算資產版本')
  const ledgerSnapshots = requireRows(data.portfolioLedgerSnapshots, '投組歷史快照')
  const goals = requireRows(data.goals, '生活目標')
  const watchConditions = requireRows(data.watchConditions, '留意條件')
  const assetSnapshots = requireRows(data.dailyAssetSnapshots, '資產快照')
  const dailyStatuses = requireRows(data.dailyDataStatus, '每日資料狀態')
  const conclusions = requireRows(data.dailyAiConclusions, '每日 AI 結論')
  const journals = requireRows(data.journalEntries, '投資筆記')

  const initialState = validatePortfolio(portfolio, trades, cashDividends, corporateEvents, now)
  validateTrades(trades, now)
  validateCashDividends(cashDividends, now)
  validateCorporateEvents(corporateEvents, now)
  validateBaselines(baselines, portfolio, initialState)
  validateLedgerReplay(initialState, trades, cashDividends, corporateEvents, importBaselineDate(portfolio, baselines))
  validateLedgerSnapshots(ledgerSnapshots, portfolio, initialState, trades, cashDividends, corporateEvents)
  validateGoals(goals)
  validateWatchConditions(watchConditions)
  validateAssetSnapshots(assetSnapshots)
  validateDailyStatuses(dailyStatuses)
  validateConclusions(conclusions)
  validateJournals(journals)

  return {
    bundle: value as unknown as ExportBundle,
    preview: {
      hasPortfolio: Boolean(portfolio),
      holdingCount: initialState?.holdings.length ?? 0,
      tradeCount: trades.length,
      activeTradeCount: trades.filter((trade) => trade.status === 'active').length,
      cashDividendCount: cashDividends.filter((dividend) => dividend.status === 'active').length,
      corporateEventCount: corporateEvents.filter((event) => event.status === 'active').length,
      baselineVersionCount: baselines.length,
      ledgerSnapshotCount: ledgerSnapshots.length,
      goalCount: goals.length,
      watchConditionCount: watchConditions.filter((condition) => condition.lifecycle_state !== 'ended').length,
      snapshotCount: assetSnapshots.length,
      dailyStatusCount: dailyStatuses.length,
      conclusionCount: conclusions.length,
      journalCount: journals.length,
    },
  }
}

function validatePortfolio(portfolio: ExportRow | null, trades: ExportRow[], cashDividends: ExportRow[], corporateEvents: ExportRow[], now: Date) {
  if (!portfolio) {
    if (trades.length > 0 || cashDividends.length > 0 || corporateEvents.length > 0) throw new Error('沒有投資組合時不能匯入投組資料。')
    return null
  }

  if (portfolio.display_currency !== 'TWD' && portfolio.display_currency !== 'USD') {
    throw new Error('投資組合顯示幣別無效。')
  }
  const initialState = portfolio.initial_state === null || portfolio.initial_state === undefined
    ? null
    : parsePortfolio(portfolio.initial_state, '起算資產')
  if (portfolio.initial_date !== null && portfolio.initial_date !== undefined) {
    validateInitialDate(String(portfolio.initial_date), now)
  }
  if (portfolio.state !== null && portfolio.state !== undefined) parsePortfolio(portfolio.state, '目前投資組合')
  validateVersion(portfolio.ledger_version, '投組資料版本', true)
  validateVersion(portfolio.initial_version, '起算資產版本', true)
  if (!initialState && (trades.length > 0 || cashDividends.length > 0 || corporateEvents.length > 0)) throw new Error('沒有起算資產時不能匯入投組資料。')
  return initialState
}

function validateTrades(trades: ExportRow[], now: Date): void {
  const groups = new Map<string, { active: number; versions: Set<number> }>()
  const byId = new Map<string, ExportRow>()
  for (const trade of trades) {
    const id = requireUuid(trade.id, '交易編號')
    if (byId.has(id)) throw new Error('交易編號不可重複。')
    byId.set(id, trade)
    if (trade.side !== 'buy' && trade.side !== 'sell') throw new Error('交易方向無效。')
    if (trade.market !== 'TW' && trade.market !== 'US') throw new Error('交易市場無效。')
    if (trade.currency !== (trade.market === 'TW' ? 'TWD' : 'USD')) throw new Error('交易市場與幣別不一致。')
    if (typeof trade.symbol !== 'string' || !/^[A-Z0-9.-]{1,20}$/.test(trade.symbol.trim().toUpperCase())) throw new Error('交易股票代號格式無效。')
    requirePositiveNumber(trade.quantity, '交易股數')
    requirePositiveNumber(trade.price, '交易價格')
    requireNonNegativeNumber(trade.fee ?? 0, '交易手續費')
    requireNonNegativeNumber(trade.tax ?? 0, '交易稅')
    if (!tradeStatuses.has(String(trade.status))) throw new Error('交易狀態無效。')
    const groupId = requireUuid(trade.transaction_group_id, '交易群組編號')
    const version = validateVersion(trade.version, '交易版本', false)
    const group = groups.get(groupId) ?? { active: 0, versions: new Set<number>() }
    if (group.versions.has(version)) throw new Error('同一交易群組的版本不可重複。')
    group.versions.add(version)
    if (trade.status === 'active') group.active += 1
    if (group.active > 1) throw new Error('同一交易群組只能有一筆有效交易。')
    groups.set(groupId, group)
    const occurredAt = requireTimestamp(trade.occurred_at, '交易日期')
    if (occurredAt.getTime() > now.getTime()) throw new Error('交易日期不能晚於現在。')
    requireTimestamp(trade.created_at, '交易建立時間')
    if (trade.previous_version_id !== null && trade.previous_version_id !== undefined) requireUuid(trade.previous_version_id, '前一版本編號')
  }

  for (const trade of trades) {
    if (trade.previous_version_id === null || trade.previous_version_id === undefined) continue
    const previous = byId.get(String(trade.previous_version_id))
    if (!previous || previous.transaction_group_id !== trade.transaction_group_id || Number(previous.version) >= Number(trade.version)) {
      throw new Error('交易版本鏈無效。')
    }
  }

}

function validateCashDividends(rows: ExportRow[], now: Date): void {
  const groups = new Map<string, { active: number; versions: Set<number> }>()
  const byId = new Map<string, ExportRow>()
  for (const dividend of rows) {
    const id = requireUuid(dividend.id, '現金股利編號')
    if (byId.has(id)) throw new Error('現金股利編號不可重複。')
    byId.set(id, dividend)
    if (dividend.market !== 'TW' && dividend.market !== 'US') throw new Error('現金股利市場無效。')
    if (dividend.currency !== (dividend.market === 'TW' ? 'TWD' : 'USD')) throw new Error('現金股利市場與幣別不一致。')
    if (typeof dividend.symbol !== 'string' || !/^[A-Z0-9.-]{1,20}$/.test(dividend.symbol.trim().toUpperCase())) throw new Error('現金股利股票代號格式無效。')
    requirePositiveNumber(dividend.amount, '現金股利金額')
    if (!tradeStatuses.has(String(dividend.status))) throw new Error('現金股利狀態無效。')
    const groupId = requireUuid(dividend.transaction_group_id, '現金股利群組編號')
    const version = validateVersion(dividend.version, '現金股利版本', false)
    const group = groups.get(groupId) ?? { active: 0, versions: new Set<number>() }
    if (group.versions.has(version)) throw new Error('同一現金股利群組的版本不可重複。')
    group.versions.add(version)
    if (dividend.status === 'active') group.active += 1
    if (group.active > 1) throw new Error('同一現金股利群組只能有一筆有效資料。')
    groups.set(groupId, group)
    const occurredAt = requireTimestamp(dividend.occurred_at, '股利入帳日期')
    if (occurredAt.getTime() > now.getTime()) throw new Error('股利入帳日期不能晚於現在。')
    requireTimestamp(dividend.created_at, '現金股利建立時間')
    if (dividend.previous_version_id !== null && dividend.previous_version_id !== undefined) requireUuid(dividend.previous_version_id, '前一現金股利編號')
  }

  for (const dividend of rows) {
    if (dividend.previous_version_id === null || dividend.previous_version_id === undefined) continue
    const previous = byId.get(String(dividend.previous_version_id))
    if (!previous || previous.transaction_group_id !== dividend.transaction_group_id || Number(previous.version) >= Number(dividend.version)) {
      throw new Error('現金股利版本鏈無效。')
    }
  }
}

function validateCorporateEvents(rows: ExportRow[], now: Date): void {
  const groups = new Map<string, { active: number; versions: Set<number> }>()
  const byId = new Map<string, ExportRow>()
  for (const event of rows) {
    const id = requireUuid(event.id, '企業事件編號')
    if (byId.has(id)) throw new Error('企業事件編號不可重複。')
    byId.set(id, event)
    if (!['stock_dividend', 'split', 'reverse_split', 'ex_right_ex_dividend'].includes(String(event.event_type))) throw new Error('企業事件類型無效。')
    if (event.market !== 'TW' && event.market !== 'US') throw new Error('企業事件市場無效。')
    if (event.currency !== (event.market === 'TW' ? 'TWD' : 'USD')) throw new Error('企業事件市場與幣別不一致。')
    if (typeof event.symbol !== 'string' || !/^[A-Z0-9.-]{1,20}$/.test(event.symbol.trim().toUpperCase())) throw new Error('企業事件股票代號格式無效。')
    const shareRatio = requireNonNegativeNumber(event.share_ratio ?? 0, '企業事件股數比例')
    const cashAmount = requireNonNegativeNumber(event.cash_amount ?? 0, '企業事件現金金額')
    if (event.event_type === 'stock_dividend' && shareRatio <= 0) throw new Error('股票股利比例必須大於 0。')
    if (event.event_type === 'split' && shareRatio <= 1) throw new Error('拆股比例必須大於 1。')
    if (event.event_type === 'reverse_split' && (shareRatio <= 0 || shareRatio >= 1)) throw new Error('合併比例必須介於 0 和 1 之間。')
    if (event.event_type !== 'ex_right_ex_dividend' && cashAmount !== 0) throw new Error('只有除權息可以記錄現金金額。')
    if (event.event_type === 'ex_right_ex_dividend' && shareRatio === 0 && cashAmount === 0) throw new Error('除權息至少要有股數比例或現金金額。')
    if (!tradeStatuses.has(String(event.status))) throw new Error('企業事件狀態無效。')
    const groupId = requireUuid(event.transaction_group_id, '企業事件群組編號')
    const version = validateVersion(event.version, '企業事件版本', false)
    const group = groups.get(groupId) ?? { active: 0, versions: new Set<number>() }
    if (group.versions.has(version)) throw new Error('同一企業事件群組的版本不可重複。')
    group.versions.add(version)
    if (event.status === 'active') group.active += 1
    if (group.active > 1) throw new Error('同一企業事件群組只能有一筆有效資料。')
    groups.set(groupId, group)
    const effectiveAt = requireTimestamp(event.effective_at, '企業事件生效日')
    if (effectiveAt.getTime() > now.getTime()) throw new Error('企業事件生效日不能晚於現在。')
    requireTimestamp(event.created_at, '企業事件建立時間')
    if (event.previous_version_id !== null && event.previous_version_id !== undefined) requireUuid(event.previous_version_id, '前一企業事件編號')
  }

  for (const event of rows) {
    if (event.previous_version_id === null || event.previous_version_id === undefined) continue
    const previous = byId.get(String(event.previous_version_id))
    if (!previous || previous.transaction_group_id !== event.transaction_group_id || Number(previous.version) >= Number(event.version)) {
      throw new Error('企業事件版本鏈無效。')
    }
  }
}

function validateLedgerReplay(initialState: ReturnType<typeof parsePortfolio> | null, trades: ExportRow[], cashDividends: ExportRow[], corporateEvents: ExportRow[], baselineAt?: string): void {
  if (!initialState) return
  const activeTrades: TransactionRecord[] = trades
    .filter((trade) => trade.status === 'active')
    .map((trade) => ({
      id: String(trade.id),
      side: trade.side as TransactionRecord['side'],
      market: trade.market as TransactionRecord['market'],
      symbol: String(trade.symbol),
      quantity: Number(trade.quantity),
      price: Number(trade.price),
      fee: Number(trade.fee ?? 0),
      tax: Number(trade.tax ?? 0),
      currency: trade.currency as TransactionRecord['currency'],
      occurredAt: String(trade.occurred_at),
      createdAt: String(trade.created_at),
      status: 'active',
    }))
  const activeDividends: CashDividend[] = cashDividends
    .filter((dividend) => dividend.status === 'active')
    .map((dividend) => ({
      id: String(dividend.id),
      market: dividend.market as CashDividend['market'],
      symbol: String(dividend.symbol),
      amount: Number(dividend.amount),
      currency: dividend.currency as CashDividend['currency'],
      occurredAt: String(dividend.occurred_at),
      createdAt: String(dividend.created_at),
      status: 'active',
    }))
  const activeCorporateEvents: CorporateEvent[] = corporateEvents
    .filter((event) => event.status === 'active')
    .map((event) => ({
      id: String(event.id),
      eventType: event.event_type as CorporateEvent['eventType'],
      market: event.market as CorporateEvent['market'],
      symbol: String(event.symbol),
      shareRatio: Number(event.share_ratio ?? 0),
      cashAmount: Number(event.cash_amount ?? 0),
      currency: event.currency as CorporateEvent['currency'],
      effectiveAt: String(event.effective_at),
      createdAt: String(event.created_at),
      status: 'active',
    }))
  try {
    replayTrades(initialState, activeTrades, activeDividends, baselineAt, activeCorporateEvents)
  } catch (error) {
    throw new Error(`交易資料無法重算：${error instanceof Error ? error.message : '資料內容不一致'}。`)
  }
}

function importBaselineDate(portfolio: ExportRow | null, baselines: ExportRow[]): string | undefined {
  if (!portfolio) return undefined
  if (typeof portfolio.initial_date === 'string') return portfolio.initial_date

  const version = Number(portfolio.initial_version)
  const baseline = baselines.find((row) => Number(row.version) === version)
    ?? [...baselines].sort((left, right) => Number(right.version) - Number(left.version))[0]
  if (typeof baseline?.initial_date === 'string') return baseline.initial_date
  return typeof baseline?.created_at === 'string' ? dateInTaipei(baseline.created_at) : undefined
}

function validateBaselines(rows: ExportRow[], portfolio: ExportRow | null, initialState: ReturnType<typeof parsePortfolio> | null): void {
  if (!portfolio && rows.length > 0) throw new Error('沒有投資組合時不能匯入起算資產版本。')
  const versions = new Set<number>()
  for (const row of rows) {
    requireUuid(row.id, '起算資產版本編號')
    const version = validateVersion(row.version, '起算資產版本', false)
    if (versions.has(version)) throw new Error('起算資產版本不可重複。')
    versions.add(version)
    parsePortfolio(row.state, '起算資產版本')
    if (row.initial_date !== null && row.initial_date !== undefined) validateDateOnly(row.initial_date, '起算日期')
    requireTimestamp(row.created_at, '起算資產版本建立時間')
  }
  if (initialState && rows.length === 0) throw new Error('缺少起算資產版本。')
}

function validateLedgerSnapshots(rows: ExportRow[], portfolio: ExportRow | null, initialState: ReturnType<typeof parsePortfolio> | null, trades: ExportRow[], cashDividends: ExportRow[], corporateEvents: ExportRow[]): void {
  if (!portfolio && rows.length > 0) throw new Error('沒有投資組合時不能匯入投組歷史快照。')
  const tradeIds = new Set(trades.map((trade) => String(trade.id)))
  const cashDividendIds = new Set(cashDividends.map((dividend) => String(dividend.id)))
  const corporateEventIds = new Set(corporateEvents.map((event) => String(event.id)))
  const versions = new Set<number>()
  for (const row of rows) {
    requireUuid(row.id, '投組歷史快照編號')
    const version = validateVersion(row.ledger_version, '投組歷史版本', false)
    if (versions.has(version)) throw new Error('投組歷史版本不可重複。')
    versions.add(version)
    validateVersion(row.baseline_version, '投組起算版本', false)
    if (!eventTypes.has(String(row.event_type))) throw new Error('投組歷史事件無效。')
    if (row.trade_id !== null && row.trade_id !== undefined && !tradeIds.has(String(row.trade_id))) throw new Error('投組歷史快照的交易編號不存在。')
    if (row.cash_dividend_id !== null && row.cash_dividend_id !== undefined && !cashDividendIds.has(String(row.cash_dividend_id))) throw new Error('投組歷史快照的現金股利編號不存在。')
    if (row.corporate_event_id !== null && row.corporate_event_id !== undefined && !corporateEventIds.has(String(row.corporate_event_id))) throw new Error('投組歷史快照的企業事件編號不存在。')
    if (String(row.event_type).startsWith('cash_dividend_') && (row.cash_dividend_id === null || row.cash_dividend_id === undefined)) throw new Error('現金股利歷史快照缺少對應資料。')
    if (String(row.event_type).startsWith('corporate_event_') && (row.corporate_event_id === null || row.corporate_event_id === undefined)) throw new Error('企業事件歷史快照缺少對應資料。')
    parsePortfolio(row.state, '投組歷史狀態')
    requireTimestamp(row.created_at, '投組歷史建立時間')
  }
  if (initialState && rows.length === 0) throw new Error('缺少投組歷史快照。')
}

function validateGoals(rows: ExportRow[]): void {
  for (const row of rows) {
    requireUuid(row.id, '生活目標編號')
    try {
      normalizeGoalDraft({
        name: typeof row.name === 'string' ? row.name : '',
        targetAmount: Number(row.target_amount),
        currentAmount: Number(row.current_amount),
        targetDate: typeof row.target_date === 'string' ? row.target_date : '',
      })
    } catch (error) {
      throw new Error(`生活目標資料無效：${error instanceof Error ? error.message : '資料內容不一致'}。`)
    }
    requireTimestamp(row.created_at, '生活目標建立時間')
    requireTimestamp(row.updated_at, '生活目標更新時間')
  }
}

function validateWatchConditions(rows: ExportRow[]): void {
  for (const row of rows) {
    try {
      parseWatchConditionRow(row)
    } catch (error) {
      throw new Error(`留意條件資料無效：${error instanceof Error ? error.message : '資料內容不一致'}。`)
    }
  }
}

function validateAssetSnapshots(rows: ExportRow[]): void {
  const dates = new Set<string>()
  for (const row of rows) {
    requireUuid(row.id, '資產快照編號')
    try {
      parseAssetSnapshotRow(row)
    } catch (error) {
      throw new Error(`資產快照資料無效：${error instanceof Error ? error.message : '資料內容不一致'}。`)
    }
    const date = String(row.snapshot_date)
    if (dates.has(date)) throw new Error('資產快照日期不可重複。')
    dates.add(date)
  }
}

function validateDailyStatuses(rows: ExportRow[]): void {
  validateUniqueDates(rows, 'status_date', '每日資料狀態日期')
  for (const row of rows) {
    requireUuid(row.id, '每日資料狀態編號')
    validateDateOnly(row.status_date, '每日資料狀態日期')
    for (const key of ['overall_status', 'quote_status', 'snapshot_status', 'conclusion_status']) {
      if (!dataStatusValues.has(String(row[key]))) throw new Error('每日資料狀態無效。')
    }
    if (!Array.isArray(row.missing_symbols) || !isRecord(row.quote_data_dates) || !isRecord(row.quote_sources)) throw new Error('每日資料狀態內容格式無效。')
    requireTimestamp(row.created_at, '每日資料狀態建立時間')
    requireTimestamp(row.updated_at, '每日資料狀態更新時間')
  }
}

function validateConclusions(rows: ExportRow[]): void {
  validateUniqueDates(rows, 'conclusion_date', '每日 AI 結論日期')
  for (const row of rows) {
    requireUuid(row.id, '每日 AI 結論編號')
    validateDateOnly(row.conclusion_date, '每日 AI 結論日期')
    if (typeof row.conclusion !== 'string' || !row.conclusion.trim() || row.conclusion.trim().length > 2000) throw new Error('每日 AI 結論內容無效。')
    if (!Array.isArray(row.details) || (row.source !== 'daily_batch' && row.source !== 'manual')) throw new Error('每日 AI 結論格式無效。')
    try {
      parseTodayConclusionDetails(row.details)
    } catch {
      throw new Error('每日 AI 結論細節格式無效。')
    }
    requireTimestamp(row.generated_at, '每日 AI 結論生成時間')
    requireTimestamp(row.created_at, '每日 AI 結論建立時間')
    requireTimestamp(row.updated_at, '每日 AI 結論更新時間')
  }
}

function validateJournals(rows: ExportRow[]): void {
  for (const row of rows) {
    requireUuid(row.id, '投資筆記編號')
    validateDateOnly(row.entry_date, '投資筆記日期')
    if (typeof row.content !== 'string' || !row.content.trim()) throw new Error('投資筆記內容不可為空白。')
    if (row.ai_summary !== null && row.ai_summary !== undefined && (typeof row.ai_summary !== 'string' || row.ai_summary.trim().length > 240)) throw new Error('投資筆記 AI 整理內容無效。')
    const hasMarket = row.market !== null && row.market !== undefined && String(row.market).trim() !== ''
    const hasSymbol = row.symbol !== null && row.symbol !== undefined && String(row.symbol).trim() !== ''
    if (hasMarket !== hasSymbol || (hasMarket && !normalizeStockSelection(row.market, row.symbol))) throw new Error('投資筆記關聯標的無效。')
    requireTimestamp(row.created_at, '投資筆記建立時間')
    requireTimestamp(row.updated_at, '投資筆記更新時間')
  }
}

function parsePortfolio(value: unknown, label: string) {
  try {
    return parsePortfolioState(value)
  } catch (error) {
    throw new Error(`${label}資料無效：${error instanceof Error ? error.message : '資料內容不一致'}。`)
  }
}

function validateUniqueDates(rows: ExportRow[], key: string, label: string): void {
  const dates = new Set<string>()
  for (const row of rows) {
    const date = String(row[key])
    if (dates.has(date)) throw new Error(`${label}不可重複。`)
    dates.add(date)
  }
}

function requireRows(value: unknown, label: string): ExportRow[] {
  if (!Array.isArray(value) || !value.every(isRecord)) throw new Error(`${label}資料格式無效。`)
  return value
}

function requireRecord(value: unknown, label: string): ExportRow {
  if (!isRecord(value)) throw new Error(`${label}資料格式無效。`)
  return value
}

function requireUuid(value: unknown, label: string): string {
  if (!isUuid(value)) throw new Error(`${label}格式無效。`)
  return value
}

function requirePositiveNumber(value: unknown, label: string): number {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) throw new Error(`${label}必須大於 0。`)
  return number
}

function requireNonNegativeNumber(value: unknown, label: string): number {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) throw new Error(`${label}不可小於 0。`)
  return number
}

function validateVersion(value: unknown, label: string, allowZero: boolean): number {
  const number = Number(value)
  if (!Number.isSafeInteger(number) || (allowZero ? number < 0 : number <= 0)) throw new Error(`${label}無效。`)
  return number
}

function requireTimestamp(value: unknown, label: string): Date {
  if (typeof value !== 'string' || !value || !Number.isFinite(new Date(value).getTime())) throw new Error(`${label}格式無效。`)
  return new Date(value)
}

function validateDateOnly(value: unknown, label: string): void {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${label}格式無效。`)
  const date = new Date(`${value}T00:00:00.000Z`)
  if (date.toISOString().slice(0, 10) !== value) throw new Error(`${label}格式無效。`)
}

function isRecord(value: unknown): value is ExportRow {
  return typeof value === 'object' && value !== null
}
