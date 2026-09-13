export type ExportRow = Record<string, unknown>

export interface ExportBundleInput {
  userId: string
  portfolio: ExportRow | null
  trades: ExportRow[]
  cashDividends: ExportRow[]
  corporateEvents?: ExportRow[]
  portfolioBaselineVersions: ExportRow[]
  portfolioLedgerSnapshots: ExportRow[]
  goals: ExportRow[]
  watchConditions: ExportRow[]
  dailyAssetSnapshots: ExportRow[]
  dailyDataStatus: ExportRow[]
  dailyAiConclusions: ExportRow[]
  journalEntries: ExportRow[]
}

export interface ExportBundle {
  format: 'investment-journal-backup'
  version: 1
  exportedAt: string
  userId: string
  data: Omit<ExportBundleInput, 'userId'>
}

export function buildExportBundle(
  input: ExportBundleInput,
  exportedAt = new Date().toISOString(),
): ExportBundle {
  return {
    format: 'investment-journal-backup',
    version: 1,
    exportedAt,
    userId: input.userId,
    data: {
      portfolio: input.portfolio ? { ...input.portfolio } : null,
      trades: copyRows(input.trades),
      cashDividends: copyRows(input.cashDividends),
      corporateEvents: copyRows(input.corporateEvents ?? []),
      portfolioBaselineVersions: copyRows(input.portfolioBaselineVersions),
      portfolioLedgerSnapshots: copyRows(input.portfolioLedgerSnapshots),
      goals: copyRows(input.goals),
      watchConditions: copyRows(input.watchConditions),
      dailyAssetSnapshots: copyRows(input.dailyAssetSnapshots),
      dailyDataStatus: copyRows(input.dailyDataStatus),
      dailyAiConclusions: copyRows(input.dailyAiConclusions),
      journalEntries: copyRows(input.journalEntries),
    },
  }
}

export function serializeJsonBackup(bundle: ExportBundle): string {
  return `${JSON.stringify(bundle, null, 2)}\n`
}

const csvHeaders = [
  '資料類型', '市場', '股票代號', '交易方向', '股數', '價格', '現金股利金額', '手續費', '交易稅', '幣別', '交易日期',
  '條件對象', '條件類型', '門檻', '條件狀態', '目標名稱', '目標金額', '目前金額',
  '目標日期', '筆記日期', '內容', 'AI整理', '快照日期', '總資產', '未實現損益',
  '資料來源', '更新時間', '企業事件類型', '股數比例', '企業事件現金金額', '企業事件生效日',
] as const

interface ReadableRow {
  type?: unknown
  market?: unknown
  symbol?: unknown
  side?: unknown
  quantity?: unknown
  price?: unknown
  dividendAmount?: unknown
  fee?: unknown
  tax?: unknown
  currency?: unknown
  tradeDate?: unknown
  targetType?: unknown
  conditionType?: unknown
  threshold?: unknown
  conditionState?: unknown
  goalName?: unknown
  targetAmount?: unknown
  currentAmount?: unknown
  targetDate?: unknown
  eventType?: unknown
  shareRatio?: unknown
  eventCashAmount?: unknown
  effectiveAt?: unknown
  journalDate?: unknown
  content?: unknown
  aiSummary?: unknown
  snapshotDate?: unknown
  totalValue?: unknown
  unrealizedPnl?: unknown
  source?: unknown
  updatedAt?: unknown
}

export function buildReadableCsv(bundle: ExportBundle): string {
  const rows: string[] = [csvHeaders.map((header) => csvCell(header, true)).join(',')]
  const portfolio = bundle.data.portfolio
  const state = asRecord(portfolio?.state)
  const holdings = Array.isArray(state?.holdings) ? state.holdings.filter(isRecord) : []
  const cash = asRecord(state?.cash)

  for (const holding of holdings) {
    rows.push(readableCsvRow({
      type: '目前持股',
      market: marketLabel(holding.market),
      symbol: holding.symbol,
      quantity: numberValue(holding.quantity),
      price: numberValue(holding.averageCost),
      currency: holding.currency,
    }))
  }
  for (const currency of ['TWD', 'USD']) {
    if (cash && currency in cash) {
      rows.push(readableCsvRow({ type: '現金', symbol: currency, quantity: numberValue(cash[currency]), currency }))
    }
  }

  for (const trade of effectiveTrades(bundle.data.trades)) {
    rows.push(readableCsvRow({
      type: '有效交易',
      market: marketLabel(trade.market),
      symbol: trade.symbol,
      side: sideLabel(trade.side),
      quantity: numberValue(trade.quantity),
      price: numberValue(trade.price),
      fee: numberValue(trade.fee ?? 0),
      tax: numberValue(trade.tax ?? 0),
      currency: trade.currency,
      tradeDate: trade.occurred_at,
    }))
  }
  for (const dividend of effectiveCashDividends(bundle.data.cashDividends)) {
    rows.push(readableCsvRow({
      type: '現金股利',
      market: marketLabel(dividend.market),
      symbol: dividend.symbol,
      dividendAmount: numberValue(dividend.amount),
      currency: dividend.currency,
      tradeDate: dividend.occurred_at,
    }))
  }
  for (const event of effectiveCorporateEvents(bundle.data.corporateEvents ?? [])) {
    rows.push(readableCsvRow({
      type: '企業事件',
      market: marketLabel(event.market),
      symbol: event.symbol,
      eventType: corporateEventLabel(event.event_type),
      shareRatio: numberValue(event.share_ratio),
      eventCashAmount: numberValue(event.cash_amount),
      currency: event.currency,
      effectiveAt: event.effective_at,
    }))
  }
  for (const goal of bundle.data.goals) {
    rows.push(readableCsvRow({
      type: '生活目標',
      goalName: goal.name,
      targetAmount: numberValue(goal.target_amount),
      currentAmount: numberValue(goal.current_amount),
      targetDate: goal.target_date,
      updatedAt: goal.updated_at,
    }))
  }
  for (const condition of bundle.data.watchConditions.filter((item) => item.lifecycle_state !== 'ended')) {
    rows.push(readableCsvRow({
      type: '目前留意條件',
      market: marketLabel(condition.market),
      symbol: condition.symbol,
      targetType: targetTypeLabel(condition.target_type),
      conditionType: conditionTypeLabel(condition.condition_type),
      threshold: numberValue(condition.threshold),
      conditionState: condition.enabled ? '啟用中' : '已停用',
      updatedAt: condition.updated_at,
    }))
  }
  for (const entry of bundle.data.journalEntries) {
    rows.push(readableCsvRow({
      type: '投資筆記',
      market: marketLabel(entry.market),
      symbol: entry.symbol,
      journalDate: entry.entry_date,
      content: entry.content,
      aiSummary: entry.ai_summary,
      updatedAt: entry.updated_at,
    }))
  }
  for (const snapshot of bundle.data.dailyAssetSnapshots) {
    rows.push(readableCsvRow({
      type: '資產快照',
      snapshotDate: snapshot.snapshot_date,
      totalValue: numberValue(snapshot.total_value),
      unrealizedPnl: numberValue(snapshot.total_unrealized_pnl),
      source: snapshot.source,
      updatedAt: snapshot.created_at,
    }))
  }
  for (const status of bundle.data.dailyDataStatus) {
    rows.push(readableCsvRow({
      type: '每日資料狀態',
      conditionState: status.overall_status,
      content: status.message,
      snapshotDate: status.status_date,
      source: jsonValue(status.quote_sources),
      updatedAt: status.updated_at,
    }))
  }
  for (const conclusion of bundle.data.dailyAiConclusions) {
    rows.push(readableCsvRow({
      type: '每日 AI 結論',
      snapshotDate: conclusion.conclusion_date,
      content: conclusion.conclusion,
      aiSummary: jsonValue(conclusion.details),
      source: conclusion.source,
      updatedAt: conclusion.generated_at,
    }))
  }

  return `\uFEFF${rows.join('\r\n')}\r\n`
}

export function effectiveTrades(trades: ExportRow[]): ExportRow[] {
  return trades
    .filter((trade) => trade.status !== 'superseded' && trade.status !== 'voided')
    .sort((left, right) => String(left.occurred_at ?? '').localeCompare(String(right.occurred_at ?? '')))
}

export function effectiveCashDividends(dividends: ExportRow[]): ExportRow[] {
  return dividends
    .filter((dividend) => dividend.status !== 'superseded' && dividend.status !== 'voided')
    .sort((left, right) => String(left.occurred_at ?? '').localeCompare(String(right.occurred_at ?? '')))
}

export function effectiveCorporateEvents(events: ExportRow[]): ExportRow[] {
  return events
    .filter((event) => event.status !== 'superseded' && event.status !== 'voided')
    .sort((left, right) => String(left.effective_at ?? '').localeCompare(String(right.effective_at ?? '')))
}

function readableCsvRow(row: ReadableRow): string {
  return [
    [row.type, true], [row.market], [row.symbol, true], [row.side], [row.quantity], [row.price], [row.dividendAmount], [row.fee], [row.tax], [row.currency], [row.tradeDate],
    [row.targetType, true], [row.conditionType, true], [row.threshold], [row.conditionState], [row.goalName, true], [row.targetAmount], [row.currentAmount],
    [row.targetDate], [row.journalDate], [row.content, true], [row.aiSummary, true], [row.snapshotDate], [row.totalValue], [row.unrealizedPnl], [row.source, true], [row.updatedAt], [row.eventType, true], [row.shareRatio], [row.eventCashAmount], [row.effectiveAt],
  ].map(([value, protectFormula]) => csvCell(value, protectFormula === true)).join(',')
}

function csvCell(value: unknown, protectFormula: boolean): string {
  let text = jsonValue(value)
  if (protectFormula && /^[=+\-@]/.test(text.trimStart())) text = `'${text}`
  return `"${text.replace(/\r\n|\r|\n/g, '\n').replace(/"/g, '""')}"`
}

function jsonValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  return JSON.stringify(value) ?? ''
}

function numberValue(value: unknown): unknown {
  if (typeof value === 'number') return Number.isFinite(value) ? value : ''
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return value
}

function copyRows(rows: ExportRow[]): ExportRow[] {
  return rows.map((row) => ({ ...row }))
}

function asRecord(value: unknown): ExportRow | null {
  return isRecord(value) ? value : null
}

function isRecord(value: unknown): value is ExportRow {
  return typeof value === 'object' && value !== null
}

function marketLabel(value: unknown): unknown {
  return value === 'TW' ? '台股' : value === 'US' ? '美股' : value
}

function sideLabel(value: unknown): unknown {
  return value === 'buy' ? '買入' : value === 'sell' ? '賣出' : value
}

function corporateEventLabel(value: unknown): unknown {
  return value === 'stock_dividend'
    ? '股票股利'
    : value === 'split'
      ? '拆股'
      : value === 'reverse_split'
        ? '合併'
        : value === 'ex_right_ex_dividend'
          ? '除權息'
          : value
}

function targetTypeLabel(value: unknown): unknown {
  return value === 'holding' ? '目前持股' : value === 'watching' ? '自選觀察' : value
}

function conditionTypeLabel(value: unknown): unknown {
  return value === 'price_above'
    ? '價格高於'
    : value === 'price_below'
      ? '價格低於'
      : value === 'compound'
        ? '複合條件'
        : value
}
