import { timingSafeEqual } from 'node:crypto'
import { createError, getHeader } from 'h3'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  createDefaultAiPreferences,
  normalizeAiPreferences,
  resolvePortfolioAiPreferences,
  type AiPreferences,
} from '../../../app/utils/ai-preferences'
import {
  calculatePortfolioSummary,
  holdingKey,
  parsePortfolioState,
  type PortfolioState,
  type TransactionRecord,
  type CashDividend,
} from '../../../app/utils/portfolio'
import {
  buildAssetSnapshotDetails,
  createAssetSnapshotValuation,
  parseAssetSnapshotRow,
  serializeAssetSnapshotDetails,
  snapshotEventsBetween,
} from '../../../app/utils/asset-snapshots'
import { createMarketDatabaseClient } from '../../utils/market-background'
import {
  resolveDailyExchangeRate,
} from '../../utils/exchange-rate'
import type { ExchangeRateData } from '../../../app/utils/exchange-rate'
import { isDailyDataStale } from '../../../app/utils/data-freshness'
import {
  fetchMarketQuotes,
  type QuoteRequest,
} from '../../utils/quotes'
import { buildQuoteMaps, dailyBatchStatus, missingQuoteKeys } from '../../utils/daily-batch'
import {
  generateTodayConclusion,
  type TodayConclusionContext,
  type TodayConclusionResult,
} from '../../utils/today-conclusion'
import {
  calculateWatchMetrics,
  evaluateWatchCondition,
  needsTechnicalData,
  parseWatchConditionRow,
  valuesForWatchRules,
  type WatchCondition,
  type WatchConditionObservation,
} from '../../../app/utils/watch-conditions'
import {
  fetchHistoricalTechnicalSeries,
  type HistoricalTechnicalRequest,
  type HistoricalTechnicalSeries,
} from '../../utils/technical-analysis'
import type { TechnicalMarket } from '../../../app/utils/technical-analysis'

const JOB_NAME = 'investment-journal-daily-batch'
const assetSnapshotSelect = 'id, snapshot_date, base_currency, usd_to_twd, exchange_rate_date, exchange_rate_source, total_value, total_unrealized_pnl, stock_value, cash_value, source, change_breakdown, created_at'
const watchConditionSelect = 'id, market, symbol, target_type, condition_type, threshold, definition, trigger_mode, frequency, enabled, evaluation_state, lifecycle_state, last_value, last_observation, last_data_date, triggered_at, ended_at, viewed_at, created_at, updated_at'

type JobStatus = 'running' | 'success' | 'partial' | 'failed'
type DataStageStatus = 'pending' | 'success' | 'partial' | 'failed' | 'skipped'

interface JobRunRow {
  id: string
  job_name: string
  run_date: string
  status: JobStatus
  started_at: string
  finished_at: string | null
  processed_count: number
  success_count: number
  partial_count: number
  failed_count: number
  error_message: string | null
}

interface PortfolioRow {
  id: string
  user_id: string
  state: unknown
  initial_date: string | null
}

interface JournalEntryContext {
  id: string
  entryDate: string
  content: string
}

interface ParsedPortfolio {
  userId: string
  portfolioId: string
  initialDate: string | null
  state: PortfolioState
}

interface InvalidPortfolio {
  userId: string
  message: string
}

interface DailyStatusInput {
  userId: string
  statusDate: string
  jobRunId: string
  overallStatus: Exclude<JobStatus, 'running'> | 'pending'
  quoteStatus: DataStageStatus
  snapshotStatus: DataStageStatus
  conclusionStatus: DataStageStatus
  missingSymbols: string[]
  quoteDataDates: Record<string, string>
  quoteSources: Record<string, string>
  message: string | null
}

function taipeiDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Taipei',
  }).format(now)
}

function matchesSecret(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided)
  const expectedBytes = Buffer.from(expected)
  return providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes)
}

function errorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : '未知錯誤').slice(0, 500)
}

async function readAiPreferences(client: SupabaseClient): Promise<Map<string, AiPreferences>> {
  const { data, error } = await client
    .from('user_ai_preferences')
    .select('user_id, account_summary_level, account_summary_format, portfolio_summary_level, portfolio_summary_format, include_journal_notes')
  if (error) return new Map()

  return new Map((data ?? []).map((row) => [row.user_id, normalizeAiPreferences(row)]))
}

async function readJournalEntries(client: SupabaseClient, userId: string): Promise<JournalEntryContext[]> {
  const { data, error } = await client
    .from('journal_entries')
    .select('id, entry_date, content, created_at')
    .eq('user_id', userId)
    .order('entry_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(8)
  if (error) throw error

  return (data ?? []).map((entry) => ({
    id: entry.id,
    entryDate: entry.entry_date,
    content: String(entry.content).trim().slice(0, 500),
  }))
}

async function readWatchConditions(client: SupabaseClient): Promise<Map<string, WatchCondition[]>> {
  const { data, error } = await client
    .from('watch_conditions')
    .select(`user_id, ${watchConditionSelect}`)
    .eq('enabled', true)

  if (error) throw error

  const conditionsByUser = new Map<string, WatchCondition[]>()
  for (const row of data ?? []) {
    const userId = typeof row.user_id === 'string' ? row.user_id : ''
    if (!userId) throw new Error('留意條件缺少使用者編號')
    const condition = parseWatchConditionRow(row)
    const conditions = conditionsByUser.get(userId) ?? []
    conditions.push(condition)
    conditionsByUser.set(userId, conditions)
  }
  return conditionsByUser
}

async function loadWatchTechnicalSeries(
  conditions: WatchCondition[],
  finmindToken: string | undefined,
): Promise<Map<string, HistoricalTechnicalSeries>> {
  const requests = [...new Map(
    conditions
      .filter(needsTechnicalData)
      .map((condition) => {
        const key = holdingKey(condition.market, condition.symbol)
        return [key, {
          market: condition.market satisfies TechnicalMarket,
          symbol: condition.symbol,
          range: '1y',
        } satisfies HistoricalTechnicalRequest] as const
      }),
  ).values()]
  const seriesByKey = new Map<string, HistoricalTechnicalSeries>()

  // ponytail: batches of three match the public technical endpoint; queue workers if watch volume grows.
  for (let index = 0; index < requests.length; index += 3) {
    const results = await Promise.all(
      requests.slice(index, index + 3).map((request) => fetchHistoricalTechnicalSeries(request, { finmindToken })),
    )
    for (const series of results) {
      if (series) seriesByKey.set(series.key, series)
    }
  }

  return seriesByKey
}

function watchObservation(
  condition: WatchCondition,
  prices: Record<string, number>,
  dataDates: Record<string, string>,
  technicalSeries: Map<string, HistoricalTechnicalSeries>,
  evaluatedAt: string,
): WatchConditionObservation {
  const key = holdingKey(condition.market, condition.symbol)
  const timeZone = condition.market === 'US' ? 'America/New_York' : 'Asia/Taipei'
  if (needsTechnicalData(condition)) {
    const series = technicalSeries.get(key)
    const metrics = series ? calculateWatchMetrics(series.bars) : null
    return {
      values: metrics ? valuesForWatchRules(condition.rules, metrics) : condition.rules.map(() => null),
      dataDate: series?.dataDate ?? null,
      evaluatedAt,
      available: Boolean(metrics && series?.dataDate && !isDailyDataStale(series.dataDate, { timeZone })),
    }
  }

  const value = prices[key]
  const dataDate = dataDates[key]
  return {
    value,
    values: condition.rules.map(() => value ?? null),
    dataDate: dataDate ?? null,
    evaluatedAt,
    available: value !== undefined && dataDate !== undefined && !isDailyDataStale(dataDate, { timeZone }),
  }
}

async function evaluateWatchConditions(
  client: SupabaseClient,
  userId: string,
  conditions: WatchCondition[],
  prices: Record<string, number>,
  dataDates: Record<string, string>,
  technicalSeries: Map<string, HistoricalTechnicalSeries>,
  evaluatedAt: string,
): Promise<string[]> {
  const triggeredSymbols: string[] = []
  for (const condition of conditions) {
    const evaluation = evaluateWatchCondition(condition, watchObservation(
      condition,
      prices,
      dataDates,
      technicalSeries,
      evaluatedAt,
    ))
    if (evaluation.next === condition) continue

    const { error } = await client
      .from('watch_conditions')
      .update({
        evaluation_state: evaluation.next.evaluationState,
        lifecycle_state: evaluation.next.lifecycleState,
        last_value: evaluation.next.lastValue,
        last_observation: evaluation.next.lastObservation,
        last_data_date: evaluation.next.lastDataDate,
        triggered_at: evaluation.next.triggeredAt,
        ended_at: evaluation.next.endedAt,
        viewed_at: evaluation.next.viewedAt,
        updated_at: evaluatedAt,
      })
      .eq('id', condition.id)
      .eq('user_id', userId)

    if (error) throw error
    if (evaluation.event === 'triggered') triggeredSymbols.push(condition.symbol)
  }
  return triggeredSymbols
}

function appendWatchMessage(message: string | null, watchMessage: string | null): string | null {
  return [message, watchMessage].filter(Boolean).join('；') || null
}

function toNumber(value: number): number {
  return Math.round(value * 100) / 100
}

async function beginJobRun(
  client: SupabaseClient,
  runDate: string,
): Promise<{ state: 'started' | 'success' | 'running'; row: JobRunRow }> {
  const { data, error } = await client.rpc('claim_daily_job_run', {
    p_job_name: JOB_NAME,
    p_run_date: runDate,
  })

  if (error) throw error

  const claim = data as {
    state?: 'started' | 'success' | 'running'
    job_run?: JobRunRow
  } | null
  if (!claim?.state || !claim.job_run?.id) {
    throw new Error('Supabase 未回傳每日批次 JobRun')
  }

  return { state: claim.state, row: claim.job_run }
}

async function finishJobRun(
  client: SupabaseClient,
  jobRunId: string,
  status: Exclude<JobStatus, 'running'>,
  counts: { processed: number; success: number; partial: number; failed: number },
  errorMessageValue: string | null,
): Promise<void> {
  const { error } = await client
    .from('job_runs')
    .update({
      status,
      finished_at: new Date().toISOString(),
      processed_count: counts.processed,
      success_count: counts.success,
      partial_count: counts.partial,
      failed_count: counts.failed,
      error_message: errorMessageValue,
    })
    .eq('id', jobRunId)

  if (error) throw error
}

async function saveDailyStatus(
  client: SupabaseClient,
  input: DailyStatusInput,
): Promise<void> {
  const { error } = await client
    .from('daily_data_status')
    .upsert({
      user_id: input.userId,
      status_date: input.statusDate,
      job_run_id: input.jobRunId,
      overall_status: input.overallStatus,
      quote_status: input.quoteStatus,
      snapshot_status: input.snapshotStatus,
      conclusion_status: input.conclusionStatus,
      missing_symbols: input.missingSymbols,
      quote_data_dates: input.quoteDataDates,
      quote_sources: input.quoteSources,
      message: input.message,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,status_date' })

  if (error) throw error
}

async function saveAssetSnapshot(
  client: SupabaseClient,
  userId: string,
  snapshotDate: string,
  summary: ReturnType<typeof calculatePortfolioSummary>,
  sources: Record<string, string>,
  exchangeRate: ExchangeRateData | null,
  portfolioId: string,
  state: PortfolioState,
  prices: Record<string, number>,
  baselineDate: string | null,
  dataNotUpdated: string[] = [],
): Promise<void> {
  const sourceLabels = [...new Set(Object.values(sources))]
  const source = sourceLabels.length > 0
    ? `${sourceLabels.join('、')}＋每日批次`
    : '每日批次（無持股）'
  const [{ data: previousRow, error: previousError }, { data: tradeRows, error: tradeError }, { data: dividendRows, error: dividendError }] = await Promise.all([
    client
      .from('daily_asset_snapshots')
      .select(assetSnapshotSelect)
      .eq('user_id', userId)
      .lt('snapshot_date', snapshotDate)
      .order('snapshot_date', { ascending: false })
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle(),
    client
      .from('trades')
      .select('id, side, market, symbol, quantity, price, fee, tax, currency, occurred_at, created_at, status')
      .eq('portfolio_id', portfolioId),
    client
      .from('cash_dividends')
      .select('id, market, symbol, amount, currency, occurred_at, created_at, status')
      .eq('portfolio_id', portfolioId),
  ])
  if (previousError) throw previousError
  if (tradeError) throw tradeError
  if (dividendError) throw dividendError

  const previousSnapshot = previousRow ? parseAssetSnapshotRow(previousRow) : null
  const trades = (tradeRows ?? []).map((trade): TransactionRecord => ({
    id: String(trade.id),
    side: trade.side,
    market: trade.market,
    symbol: String(trade.symbol),
    quantity: Number(trade.quantity),
    price: Number(trade.price),
    fee: Number(trade.fee ?? 0),
    tax: Number(trade.tax ?? 0),
    currency: trade.currency,
    occurredAt: String(trade.occurred_at),
    createdAt: String(trade.created_at),
    status: trade.status,
  }))
  const cashDividends = (dividendRows ?? []).map((dividend): CashDividend => ({
    id: String(dividend.id),
    market: dividend.market,
    symbol: String(dividend.symbol),
    amount: Number(dividend.amount),
    currency: dividend.currency,
    occurredAt: String(dividend.occurred_at),
    createdAt: String(dividend.created_at),
    status: dividend.status,
  }))
  const valuation = createAssetSnapshotValuation(
    state,
    prices,
    exchangeRate && (state.cash.USD > 0 || state.holdings.some((holding) => holding.currency === 'USD'))
      ? exchangeRate.usdToTwd
      : null,
  )
  const details = buildAssetSnapshotDetails(
    valuation,
    previousSnapshot?.details?.valuation ?? null,
    snapshotEventsBetween(trades, cashDividends, {
      fromDate: previousSnapshot?.snapshotDate ?? null,
      toDate: snapshotDate,
      baselineDate,
    }),
    {
      dataNotUpdated: [
        ...(previousSnapshot && !previousSnapshot.details ? ['前一筆快照沒有拆解資料'] : []),
        ...dataNotUpdated,
      ],
      previousSnapshotAvailable: Boolean(previousSnapshot),
    },
  )
  const { error } = await client
    .from('daily_asset_snapshots')
    .upsert({
      user_id: userId,
      snapshot_date: snapshotDate,
      base_currency: 'TWD',
      ...(exchangeRate
        ? {
            usd_to_twd: exchangeRate.usdToTwd,
            exchange_rate_date: exchangeRate.rateDate,
            exchange_rate_source: exchangeRate.source,
          }
        : {}),
      total_value: toNumber(summary.totalValue),
      total_unrealized_pnl: toNumber(summary.totalUnrealizedPnl),
      stock_value: toNumber(summary.stockValue),
      cash_value: toNumber(summary.cashValue),
      change_breakdown: serializeAssetSnapshotDetails(details),
      source,
    }, { onConflict: 'user_id,snapshot_date' })

  if (error) throw error
}

async function saveConclusion(
  client: SupabaseClient,
  userId: string,
  conclusionDate: string,
  jobRunId: string,
  result: TodayConclusionResult,
): Promise<void> {
  const { error } = await client
    .from('daily_ai_conclusions')
    .upsert({
      user_id: userId,
      conclusion_date: conclusionDate,
      job_run_id: jobRunId,
      conclusion: result.conclusion.trim(),
      details: result.details,
      summary_format: result.format,
      journal_entry_ids: result.journalEntryIds,
      source: 'daily_batch',
      generated_at: result.generatedAt,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,conclusion_date' })

  if (error) throw error
}

function conclusionContext(
  summary: ReturnType<typeof calculatePortfolioSummary>,
  quoteUpdatedAt: string,
  journalEntries: JournalEntryContext[] = [],
): TodayConclusionContext {
  return {
    displayCurrency: summary.displayCurrency,
    totalValue: summary.totalValue,
    stockAllocation: summary.stockAllocation,
    cashAllocation: summary.cashAllocation,
    holdings: summary.holdings.map((holding) => ({
      market: holding.market,
      symbol: holding.symbol,
      marketValue: holding.marketValue,
      unrealizedPnl: holding.unrealizedPnl,
      allocation: holding.allocation,
    })),
    quoteUpdatedAt,
    journalEntries,
  }
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const expectedSecret = config.dailyBatchSecret
  const providedSecret = getHeader(event, 'x-daily-batch-secret') ?? ''

  if (!expectedSecret) {
    throw createError({ statusCode: 503, statusMessage: '尚未設定每日批次 secret' })
  }
  if (!matchesSecret(providedSecret, expectedSecret)) {
    throw createError({ statusCode: 401, statusMessage: '每日批次驗證失敗' })
  }

  const client = createMarketDatabaseClient(event, true)
  if (!client) {
    throw createError({ statusCode: 503, statusMessage: '尚未設定每日批次所需的 Supabase server key' })
  }

  const { data: settings, error: settingsError } = await client
    .from('system_settings')
    .select('daily_batch_enabled')
    .eq('id', true)
    .maybeSingle()
  if (settingsError) {
    throw createError({ statusCode: 503, statusMessage: '系統設定尚未準備好，請先執行最新的 Supabase 設定 SQL' })
  }
  if (settings?.daily_batch_enabled === false) {
    return { skipped: true, reason: 'daily_batch_disabled' }
  }

  const runDate = taipeiDate()
  const started = await beginJobRun(client, runDate)
  if (started.state === 'success') {
    return { jobRun: started.row, reused: true }
  }
  if (started.state === 'running') {
    throw createError({ statusCode: 409, statusMessage: '今天的每日批次正在執行中' })
  }

  const counts = { processed: 0, success: 0, partial: 0, failed: 0 }

  try {
    const { data, error } = await client
      .from('portfolios')
      .select('id, user_id, state, initial_date')
      .not('initial_state', 'is', null)

    if (error) throw error

    const portfolios = (data ?? []) as PortfolioRow[]
    const watchConditionsByUser = await readWatchConditions(client)
    const activeWatchConditions = [...watchConditionsByUser.values()].flat()
    const aiPreferencesByUser = await readAiPreferences(client)
    const pendingUpdatedAt = new Date().toISOString()
    if (portfolios.length > 0) {
      const { error: pendingError } = await client
        .from('daily_data_status')
        .upsert(portfolios.map((portfolio) => ({
          user_id: portfolio.user_id,
          status_date: runDate,
          job_run_id: started.row.id,
          overall_status: 'pending',
          quote_status: 'pending',
          snapshot_status: 'pending',
          conclusion_status: 'pending',
          missing_symbols: [],
          quote_data_dates: {},
          quote_sources: {},
          message: null,
          updated_at: pendingUpdatedAt,
        })), { onConflict: 'user_id,status_date' })
      if (pendingError) throw pendingError
    }

    const parsed: ParsedPortfolio[] = []
    const invalid: InvalidPortfolio[] = []
    for (const portfolio of portfolios) {
      try {
        parsed.push({
          userId: portfolio.user_id,
          portfolioId: portfolio.id,
          initialDate: portfolio.initial_date,
          state: parsePortfolioState(portfolio.state),
        })
      } catch (error) {
        invalid.push({ userId: portfolio.user_id, message: errorMessage(error) })
      }
    }

    const quoteRequests = [...new Map([
      ...parsed.flatMap(({ state }) => state.holdings.map((holding) => {
        const key = holdingKey(holding.market, holding.symbol)
        return [key, { market: holding.market, symbol: holding.symbol } satisfies QuoteRequest] as const
      })),
      ...activeWatchConditions.map((condition) => {
        const key = holdingKey(condition.market, condition.symbol)
        return [key, { market: condition.market, symbol: condition.symbol } satisfies QuoteRequest] as const
      }),
    ]).values()]
    const quoteResults = await fetchMarketQuotes(quoteRequests, {
      fugleApiKey: config.fugleApiKey,
      finmindToken: config.finmindToken,
      alphaVantageApiKey: config.alphaVantageApiKey,
      fredApiKey: config.fredApiKey,
    })
    const quotes = new Map(quoteResults.map((result) => [result.key, result]))
    const { prices, dataDates, sources } = buildQuoteMaps(quoteResults)
    const fetchedAt = new Date().toISOString()
    const watchTechnicalSeries = await loadWatchTechnicalSeries(activeWatchConditions, config.finmindToken)
    const parsedByUser = new Map(parsed.map((portfolio) => [portfolio.userId, portfolio]))
    const invalidByUser = new Map(invalid.map((portfolio) => [portfolio.userId, portfolio]))
    let exchangeRate: ExchangeRateData | null = null
    let exchangeRateWarning: string | null = null
    if (portfolios.length > 0) {
      try {
        const resolved = await resolveDailyExchangeRate(client, runDate)
        exchangeRate = resolved.data
        exchangeRateWarning = resolved.warning ?? null
      } catch {
        exchangeRateWarning = '匯率目前無法取得，含美元資產的快照與 AI 結論暫不保存。'
      }
    }

    // ponytail: sequential AI calls keep this personal MVP within provider limits; queue workers if user count grows.
    for (const portfolio of portfolios) {
      counts.processed += 1
      const invalidPortfolio = invalidByUser.get(portfolio.user_id)
      if (invalidPortfolio) {
        counts.failed += 1
        await saveDailyStatus(client, {
          userId: portfolio.user_id,
          statusDate: runDate,
          jobRunId: started.row.id,
          overallStatus: 'failed',
          quoteStatus: 'failed',
          snapshotStatus: 'skipped',
          conclusionStatus: 'skipped',
          missingSymbols: [],
          quoteDataDates: {},
          quoteSources: {},
          message: invalidPortfolio.message,
        })
        continue
      }

      const parsedPortfolio = parsedByUser.get(portfolio.user_id)
      if (!parsedPortfolio) {
        counts.failed += 1
        await saveDailyStatus(client, {
          userId: portfolio.user_id,
          statusDate: runDate,
          jobRunId: started.row.id,
          overallStatus: 'failed',
          quoteStatus: 'failed',
          snapshotStatus: 'skipped',
          conclusionStatus: 'skipped',
          missingSymbols: [],
          quoteDataDates: {},
          quoteSources: {},
          message: '找不到可處理的投資組合資料',
        })
        continue
      }

      const state = parsedPortfolio.state
      const userQuoteKeys = state.holdings.map((holding) => holdingKey(holding.market, holding.symbol))
      const userDataDates = Object.fromEntries(
        userQuoteKeys.filter((key) => dataDates[key]).map((key) => [key, dataDates[key]]),
      )
      const userSources = Object.fromEntries(
        userQuoteKeys.filter((key) => sources[key]).map((key) => [key, sources[key]]),
      )
      let watchStatusMessage: string | null = null
      const userWatchConditions = watchConditionsByUser.get(portfolio.user_id) ?? []
      if (userWatchConditions.length > 0) {
        try {
          const triggeredSymbols = await evaluateWatchConditions(
            client,
            portfolio.user_id,
            userWatchConditions,
            prices,
            dataDates,
            watchTechnicalSeries,
            fetchedAt,
          )
          if (triggeredSymbols.length > 0) {
            watchStatusMessage = triggeredSymbols.length === 1
              ? `${triggeredSymbols[0]} 的留意條件已成立。`
              : `${triggeredSymbols.length} 個留意條件已成立。`
          }
        } catch (error) {
          watchStatusMessage = `留意條件未更新：${errorMessage(error)}`
        }
      }
      const staleQuoteLabels = userQuoteKeys
        .filter((key) => isDailyDataStale(userDataDates[key], {
          timeZone: key.startsWith('US:') ? 'America/New_York' : 'Asia/Taipei',
        }))
        .map((key) => key.split(':')[1] ?? key)
      const missingSymbols = missingQuoteKeys(state, quotes)

      if (missingSymbols.length > 0) {
        counts.partial += 1
        await saveDailyStatus(client, {
          userId: portfolio.user_id,
          statusDate: runDate,
          jobRunId: started.row.id,
          overallStatus: 'partial',
          quoteStatus: 'partial',
          snapshotStatus: 'skipped',
          conclusionStatus: 'skipped',
          missingSymbols,
          quoteDataDates: userDataDates,
          quoteSources: userSources,
          message: appendWatchMessage(`資料尚未更新：行情資料不完整，暫不保存資產快照與 AI 結論：${missingSymbols.join('、')}`, watchStatusMessage),
        })
        continue
      }

      const hasForeignCurrency = state.cash.USD > 0 || state.holdings.some((holding) => holding.currency === 'USD')
      if (hasForeignCurrency && !exchangeRate) {
        counts.partial += 1
        await saveDailyStatus(client, {
          userId: portfolio.user_id,
          statusDate: runDate,
          jobRunId: started.row.id,
          overallStatus: 'partial',
          quoteStatus: 'success',
          snapshotStatus: 'skipped',
          conclusionStatus: 'skipped',
          missingSymbols: [],
          quoteDataDates: userDataDates,
          quoteSources: userSources,
          message: appendWatchMessage(`資料尚未更新：${exchangeRateWarning ?? '匯率目前無法取得，含美元資產的快照與 AI 結論暫不保存。'}`, watchStatusMessage),
        })
        continue
      }

      const summary = calculatePortfolioSummary(state, {
        displayCurrency: 'TWD',
        prices,
        usdToTwd: exchangeRate?.usdToTwd ?? 1,
      })

      try {
        await saveAssetSnapshot(
          client,
          portfolio.user_id,
          runDate,
          summary,
          userSources,
          exchangeRate,
          parsedPortfolio.portfolioId,
          state,
          prices,
          parsedPortfolio.initialDate,
          [
            ...(staleQuoteLabels.length > 0 ? [`行情尚未更新：${staleQuoteLabels.join('、')}`] : []),
            ...(exchangeRateWarning && hasForeignCurrency ? [exchangeRateWarning] : []),
          ],
        )
      } catch (error) {
        counts.failed += 1
        await saveDailyStatus(client, {
          userId: portfolio.user_id,
          statusDate: runDate,
          jobRunId: started.row.id,
          overallStatus: 'failed',
          quoteStatus: 'success',
          snapshotStatus: 'failed',
          conclusionStatus: 'skipped',
          missingSymbols: [],
          quoteDataDates: userDataDates,
          quoteSources: userSources,
          message: appendWatchMessage(`資產快照保存失敗：${errorMessage(error)}`, watchStatusMessage),
        })
        continue
      }

      const userAiPreferences = aiPreferencesByUser.get(portfolio.user_id) ?? createDefaultAiPreferences()
      const resolvedAiPreferences = resolvePortfolioAiPreferences(userAiPreferences)
      if (resolvedAiPreferences.length === 'off') {
        counts.success += 1
        await saveDailyStatus(client, {
          userId: portfolio.user_id,
          statusDate: runDate,
          jobRunId: started.row.id,
          overallStatus: 'success',
          quoteStatus: 'success',
          snapshotStatus: 'success',
          conclusionStatus: 'skipped',
          missingSymbols: [],
          quoteDataDates: userDataDates,
          quoteSources: userSources,
          message: appendWatchMessage('AI 今日結論依帳號設定關閉，原始資料已保存。', watchStatusMessage),
        })
        continue
      }

      let journalEntries: JournalEntryContext[] = []

      try {
        if (resolvedAiPreferences.includeJournalNotes) {
          journalEntries = await readJournalEntries(client, portfolio.user_id)
        }
        if (!config.geminiApiKey) throw new Error('尚未設定 Gemini API 金鑰')
        const conclusion = await generateTodayConclusion(conclusionContext(summary, fetchedAt, journalEntries), {
          apiKey: config.geminiApiKey,
          model: config.geminiModel || 'gemini-2.5-flash',
          preferences: userAiPreferences,
        })
        await saveConclusion(client, portfolio.user_id, runDate, started.row.id, conclusion)
        const rateWarning = hasForeignCurrency ? exchangeRateWarning : null
        if (rateWarning) counts.partial += 1
        else counts.success += 1
        await saveDailyStatus(client, {
          userId: portfolio.user_id,
          statusDate: runDate,
          jobRunId: started.row.id,
          overallStatus: rateWarning ? 'partial' : 'success',
          quoteStatus: 'success',
          snapshotStatus: 'success',
          conclusionStatus: 'success',
          missingSymbols: [],
          quoteDataDates: userDataDates,
          quoteSources: userSources,
          message: appendWatchMessage(rateWarning, watchStatusMessage),
        })
      } catch (error) {
        counts.partial += 1
        await saveDailyStatus(client, {
          userId: portfolio.user_id,
          statusDate: runDate,
          jobRunId: started.row.id,
          overallStatus: 'partial',
          quoteStatus: 'success',
          snapshotStatus: 'success',
          conclusionStatus: 'failed',
          missingSymbols: [],
          quoteDataDates: userDataDates,
          quoteSources: userSources,
          message: [
            exchangeRateWarning && hasForeignCurrency ? exchangeRateWarning : null,
            `AI 結論未保存：${errorMessage(error)}`,
            watchStatusMessage,
          ].filter(Boolean).join('；'),
        })
      }
    }

    const status: Exclude<JobStatus, 'running'> = dailyBatchStatus(counts)
    await finishJobRun(client, started.row.id, status, counts, null)

    return {
      jobRun: {
        ...started.row,
        status,
        finished_at: new Date().toISOString(),
        processed_count: counts.processed,
        success_count: counts.success,
        partial_count: counts.partial,
        failed_count: counts.failed,
        error_message: null,
      },
      reused: false,
    }
  } catch (error) {
    const message = errorMessage(error)
    await finishJobRun(client, started.row.id, 'failed', counts, message).catch(() => undefined)
    throw createError({ statusCode: 502, statusMessage: '每日批次執行失敗' })
  }
})
