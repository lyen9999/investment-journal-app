<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, shallowRef, watch } from 'vue'
import type { User } from '@supabase/supabase-js'
import AccountPanel from './components/account/AccountPanel.vue'
import AiPreferences from './components/account/AiPreferences.vue'
import AiConclusionTrace from './components/ai/AiConclusionTrace.vue'
import DataExportPanel from './components/account/DataExportPanel.vue'
import DataImportPanel from './components/account/DataImportPanel.vue'
import QuoteSourcePreferences from './components/account/QuoteSourcePreferences.vue'
import ThemePreferences from './components/account/ThemePreferences.vue'
import AdminPanel from './components/admin/AdminPanel.vue'
import GoalForm from './components/goals/GoalForm.vue'
import GoalList from './components/goals/GoalList.vue'
import LayoutEditor from './components/layout/LayoutEditor.vue'
import NewsDigest from './components/NewsDigest.vue'
import MarketBackground from './components/market/MarketBackground.vue'
import AssetSnapshotChart from './components/snapshots/AssetSnapshotChart.vue'
import SnapshotRangeForm from './components/snapshots/SnapshotRangeForm.vue'
import InitialPortfolioForm from './components/transactions/InitialPortfolioForm.vue'
import CashDividendForm from './components/transactions/CashDividendForm.vue'
import CashDividendList from './components/transactions/CashDividendList.vue'
import CorporateEventForm from './components/transactions/CorporateEventForm.vue'
import CorporateEventList from './components/transactions/CorporateEventList.vue'
import AnnualizedReturnSummary from './components/transactions/AnnualizedReturnSummary.vue'
import RealizedPnlSummary from './components/transactions/RealizedPnlSummary.vue'
import TradeForm from './components/transactions/TradeForm.vue'
import TransactionList from './components/transactions/TransactionList.vue'
import StockDetailView from './components/stocks/StockDetailView.vue'
import TechnicalAnalysisView from './components/technical-analysis/TechnicalAnalysisView.vue'
import WatchConditionForm from './components/watch-conditions/WatchConditionForm.vue'
import WatchConditionList from './components/watch-conditions/WatchConditionList.vue'
import { useAccountApi } from './composables/useAccountApi'
import UiBadge from './components/ui/Badge.vue'
import UiButton from './components/ui/Button.vue'
import UiCard from './components/ui/Card.vue'
import {
  assertCorporateEventAtOrAfterBaseline,
  assertTradeAtOrAfterBaseline,
  calculateInvestmentReturn,
  calculatePortfolioSummary,
  calculateRealizedPnl,
  dateInTaipei,
  emptyPortfolio,
  holdingKey,
  parsePortfolioState,
  replayTrades,
  tradeFromDraft,
  validateInitialDate,
} from './utils/portfolio'
import { useInvestmentSupabase } from './utils/supabase'
import { newsFetchErrorMessage, newsQueryForPortfolio, processNewsArticles } from './utils/news'
import { normalizeGoalDraft, parseGoalRow } from './utils/goals'
import {
  buildAssetSnapshotDetails,
  createAssetSnapshotValuation,
  parseAssetSnapshotRow,
  serializeAssetSnapshotDetails,
  snapshotDateRange,
  snapshotEventsBetween,
  type SnapshotDateRange,
} from './utils/asset-snapshots'
import { parseExchangeRateData, type ExchangeRateData } from './utils/exchange-rate'
import {
  AI_STALE_AFTER_MS,
  getDailyDataFreshness,
  getTimestampFreshness,
  isDailyDataStale,
  isTimestampBefore,
  NEWS_STALE_AFTER_MS,
} from './utils/data-freshness'
import { selectQuoteSources } from './utils/market-sources'
import {
  createDefaultAiPreferences,
  normalizeAiPreferences,
  resolvePortfolioAiPreferences,
  type AiPreferences as AiPreferenceState,
} from './utils/ai-preferences'
import {
  createDefaultQuoteSourcePreferences,
  normalizeQuoteSourcePreferences,
  sourceOrderForMarket,
  type QuoteSourceKey,
  type QuoteSourcePreferences as QuoteSourcePreferenceState,
} from './utils/quote-sources'
import {
  createDefaultThemePreference,
  isThemePreference,
  normalizeThemePreference,
  type ThemePreference,
} from './utils/theme-preferences'
import { useMarketBackground } from './composables/useMarketBackground'
import { useStockDetail } from './composables/useStockDetail'
import { useOnboardingTour } from './composables/useOnboardingTour'
import { useCloudPreference, useSyncStatus, type CloudPreferenceHandlers } from './composables/useCloudPreference'
import OnboardingTourOverlay from './components/onboarding/OnboardingTourOverlay.vue'
import { hasSeenOnboardingTour } from './utils/onboarding-tour'
import {
  cloneLayoutConfig,
  createDefaultLayouts,
  layoutStorageKey,
  legacyLayoutStorageKey,
  maxVisibleModules,
  moveLayoutModule,
  normalizeLayoutName,
  normalizeLayoutConfig,
  parseSavedLayoutRow,
  setLayoutVisibility,
  setLayoutWidth,
  type LayoutConfig,
  type LayoutModuleKey,
  type LayoutPreset,
  type LayoutWidth,
  type SavedLayout,
} from './utils/layouts'
import {
  calculateWatchMetrics,
  evaluateWatchCondition,
  needsTechnicalData,
  normalizeWatchConditionDraft,
  parseWatchConditionRow,
  toWatchConditionInsertFields,
  valuesForWatchRules,
} from './utils/watch-conditions'
import type {
  Currency,
  CashDividend,
  CashDividendDraft,
  CorporateEvent,
  CorporateEventDraft,
  Market,
  PortfolioSummary,
  PortfolioState,
  Trade,
  TradeDraft,
  TransactionRecord,
} from './utils/portfolio'
import type { Goal, GoalDraft } from './utils/goals'
import type { AssetSnapshot } from './utils/asset-snapshots'
import type {
  WatchCondition,
  WatchConditionDraft,
  WatchConditionDraftInput,
  WatchConditionObservation,
} from './utils/watch-conditions'
import type { TechnicalSeries } from './utils/technical-analysis'
import type { AccountSummary } from './utils/account'
import { parseTodayConclusionDetails, type TodayConclusionDetail, type TodayConclusionSourceRef } from './utils/ai-conclusion'
import {
  filterJournalEntriesForStock,
  filterTransactionsForStock,
  normalizeStockSelection,
  stockDetailPath,
  stockSelectionFromPath,
  type JournalEntry,
  type StockSelection,
} from './utils/stock-detail'

interface TodayConclusion {
  conclusion: string
  details: TodayConclusionDetail[]
  generatedAt: string
  format: 'paragraph' | 'bullets'
  usedJournalEntryIds: string[]
  conclusionDate?: string
  source?: 'daily_batch' | 'manual' | 'live'
}

interface TodayConclusionApiResponse {
  conclusion: string
  details: unknown
  generatedAt: string
  format: 'paragraph' | 'bullets'
  journalEntryIds?: unknown
}

type DailyDataStatusValue = 'pending' | 'success' | 'partial' | 'failed' | 'skipped'

interface DailyDataStatus {
  statusDate: string
  overallStatus: Exclude<DailyDataStatusValue, 'skipped'>
  quoteStatus: DailyDataStatusValue
  snapshotStatus: DailyDataStatusValue
  conclusionStatus: DailyDataStatusValue
  message: string | null
  updatedAt: string
}

interface NewsArticle {
  source: string
  title: string
  description: string
  url: string
  publishedAt: string
  translatedTitle?: string
  matchedHoldingLabels: string[]
  relatedCount: number
  relatedSources: string[]
}

interface NewsSummary {
  conclusion: string
  highlights: string[]
  disclaimer: string
  translatedTitles: string[]
  generatedAt: string
  format: 'paragraph' | 'bullets'
}

interface LedgerMutation {
  state: PortfolioState
  ledgerVersion: number
  initialVersion: number
  trade?: TransactionRecord
  previousTradeId?: string
  cashDividend?: CashDividend
  previousCashDividendId?: string
  corporateEvent?: CorporateEvent
  previousCorporateEventId?: string
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null
}

function mapTransactionRow(trade: Record<string, any>): TransactionRecord {
  return {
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
    transactionGroupId: String(trade.transaction_group_id ?? trade.id),
    version: Number(trade.version ?? 1),
    status: trade.status === 'superseded' || trade.status === 'voided' ? trade.status : 'active',
    previousVersionId: trade.previous_version_id ?? null,
    voidedAt: trade.voided_at ?? null,
    voidReason: trade.void_reason ?? null,
  }
}

function mapCashDividendRow(dividend: Record<string, any>): CashDividend {
  return {
    id: String(dividend.id),
    market: dividend.market,
    symbol: String(dividend.symbol),
    amount: Number(dividend.amount),
    currency: dividend.currency,
    occurredAt: String(dividend.occurred_at),
    createdAt: String(dividend.created_at),
    transactionGroupId: String(dividend.transaction_group_id ?? dividend.id),
    version: Number(dividend.version ?? 1),
    status: dividend.status === 'superseded' || dividend.status === 'voided' ? dividend.status : 'active',
    previousVersionId: dividend.previous_version_id ?? null,
    voidedAt: dividend.voided_at ?? null,
    voidReason: dividend.void_reason ?? null,
  }
}

function mapCorporateEventRow(event: Record<string, any>): CorporateEvent {
  return {
    id: String(event.id),
    eventType: event.event_type,
    market: event.market,
    symbol: String(event.symbol),
    shareRatio: Number(event.share_ratio ?? 0),
    cashAmount: Number(event.cash_amount ?? 0),
    currency: event.currency,
    effectiveAt: String(event.effective_at),
    createdAt: String(event.created_at),
    transactionGroupId: String(event.transaction_group_id ?? event.id),
    version: Number(event.version ?? 1),
    status: event.status === 'superseded' || event.status === 'voided' ? event.status : 'active',
    previousVersionId: event.previous_version_id ?? null,
    voidedAt: event.voided_at ?? null,
    voidReason: event.void_reason ?? null,
  }
}

function parseLedgerMutation(value: unknown): LedgerMutation {
  if (!isRecord(value) || !isRecord(value.state)) {
    throw new Error('Supabase 未回傳完整的投資組合結果')
  }

  const ledgerVersion = Number(value.ledger_version)
  const initialVersion = Number(value.initial_version)
  if (!Number.isSafeInteger(ledgerVersion) || !Number.isSafeInteger(initialVersion)) {
    throw new Error('Supabase 未回傳完整的資料版本')
  }

  return {
    state: parsePortfolioState(value.state),
    ledgerVersion,
    initialVersion,
    trade: isRecord(value.trade) ? mapTransactionRow(value.trade) : undefined,
    previousTradeId: typeof value.previous_trade_id === 'string' ? value.previous_trade_id : undefined,
    cashDividend: isRecord(value.cash_dividend) ? mapCashDividendRow(value.cash_dividend) : undefined,
    previousCashDividendId: typeof value.previous_cash_dividend_id === 'string' ? value.previous_cash_dividend_id : undefined,
    corporateEvent: isRecord(value.corporate_event) ? mapCorporateEventRow(value.corporate_event) : undefined,
    previousCorporateEventId: typeof value.previous_corporate_event_id === 'string' ? value.previous_corporate_event_id : undefined,
  }
}

const watchConditionSelect = 'id, market, symbol, target_type, condition_type, threshold, definition, trigger_mode, frequency, enabled, evaluation_state, lifecycle_state, last_value, last_observation, last_data_date, triggered_at, ended_at, viewed_at, created_at, updated_at'
const assetSnapshotSelect = 'id, snapshot_date, base_currency, usd_to_twd, exchange_rate_date, exchange_rate_source, total_value, total_unrealized_pnl, stock_value, cash_value, source, change_breakdown, created_at'

useHead({
  title: '盤根｜我的投資日誌',
  meta: [
    {
      name: 'description',
      content: '用日常、看得懂的方式，記下自己的投資狀態。',
    },
  ],
})

const demoPortfolio: PortfolioState = {
  ...emptyPortfolio({ TWD: 256_200 }),
  holdings: [
    {
      market: 'TW',
      symbol: '0050',
      quantity: 3_000,
      averageCost: 140,
      currency: 'TWD',
    },
    {
      market: 'TW',
      symbol: '2330',
      quantity: 400,
      averageCost: 760,
      currency: 'TWD',
    },
    {
      market: 'US',
      symbol: 'VOO',
      quantity: 10,
      averageCost: 800,
      currency: 'USD',
    },
  ],
}

const holdingNames: Record<string, string> = {
  'TW:0050': '台股 ETF',
  'TW:2330': '台積電',
  'US:VOO': '美股 ETF',
}

const demoPrices: Record<string, number> = {
  [holdingKey('TW', '0050')]: 147.6,
  [holdingKey('TW', '2330')]: 796,
  [holdingKey('US', 'VOO')]: 845.57,
}

const demoGoals: Goal[] = [
  {
    id: 'demo-goal-home',
    name: '六年後的自住房準備金',
    targetAmount: 5_000_000,
    currentAmount: 1_730_000,
    targetDate: '2032-06-30',
    createdAt: '2026-08-18T00:00:00.000Z',
    updatedAt: '2026-08-18T00:00:00.000Z',
  },
]

const demoWatchConditions: WatchCondition[] = [
  {
    id: 'demo-watch-2330',
    market: 'TW',
    symbol: '2330',
    targetType: 'holding',
    conditionType: 'price_below',
    threshold: 1_000,
    rules: [{ type: 'price', comparator: 'below', threshold: 1_000 }],
    triggerMode: 'crossing',
    frequency: 'periodic',
    enabled: true,
    evaluationState: 'attention',
    lifecycleState: 'active',
    lastValue: 982,
    lastObservation: [982],
    lastDataDate: '2026-08-17',
    triggeredAt: '2026-08-17T08:00:00.000Z',
    endedAt: null,
    viewedAt: null,
    createdAt: '2026-08-17T08:00:00.000Z',
    updatedAt: '2026-08-17T08:00:00.000Z',
  },
  {
    id: 'demo-watch-0050',
    market: 'TW',
    symbol: '0050',
    targetType: 'holding',
    conditionType: 'price_above',
    threshold: 140,
    rules: [{ type: 'price', comparator: 'above', threshold: 140 }],
    triggerMode: 'crossing',
    frequency: 'periodic',
    enabled: true,
    evaluationState: 'normal',
    lifecycleState: 'active',
    lastValue: 147.6,
    lastObservation: [147.6],
    lastDataDate: '2026-08-17',
    triggeredAt: null,
    endedAt: null,
    viewedAt: null,
    createdAt: '2026-08-17T08:00:00.000Z',
    updatedAt: '2026-08-17T08:00:00.000Z',
  },
]

const defaultTodayConclusion: TodayConclusion = {
  conclusion: '登入後，這裡會根據你的投資資料，整理一段今天的結論。',
  details: [
    {
      text: '這段結論只根據目前載入的投資組合和行情資料。',
      sourceRefs: [{ sourceType: 'portfolio', sourceId: 'portfolio-details', displayLabel: '示範投資配置明細' }],
    },
    {
      text: '它不替你下買賣決定，你可以把它當成今天的資料整理。',
      sourceRefs: [{ sourceType: 'portfolio', sourceId: 'portfolio-details', displayLabel: '示範投資配置明細' }],
    },
  ],
  generatedAt: '',
  format: 'paragraph',
  usedJournalEntryIds: [],
}

const defaultNewsSummary: NewsSummary = {
  conclusion: '登入後，這裡會整理和你目前持股有關的新聞。',
  highlights: [],
  disclaimer: '新聞摘要只幫你快速了解背景，不代表買賣建議。',
  translatedTitles: [],
  generatedAt: '',
  format: 'paragraph',
}

const disabledTodayConclusion: TodayConclusion = {
  conclusion: 'AI 今日整理目前關閉；原始投資資料仍可查看。',
  details: [],
  generatedAt: '',
  format: 'paragraph',
  usedJournalEntryIds: [],
}

const disabledNewsSummary: NewsSummary = {
  conclusion: 'AI 新聞摘要目前關閉；你仍可以直接閱讀原始新聞。',
  highlights: [],
  disclaimer: 'AI 新聞摘要已關閉；新聞原文仍可查看。',
  translatedTitles: [],
  generatedAt: '',
  format: 'paragraph',
}

const supabase = useInvestmentSupabase()
const accountApi = useAccountApi(supabase)
const {
  data: marketBackground,
  loading: marketBackgroundLoading,
  error: marketBackgroundError,
  staleIndicators: marketBackgroundStaleIndicators,
  refresh: refreshMarketBackground,
} = useMarketBackground()
const currentUser = shallowRef<User | null>(null)
const accountProfile = shallowRef<AccountSummary | null>(null)
const accountLoading = shallowRef(false)
const isAdmin = computed(() => accountProfile.value?.role === 'admin' && accountProfile.value.status === 'active')
const isAccountActive = computed(() => Boolean(currentUser.value && accountProfile.value?.status === 'active'))
const accountInitial = computed(() => currentUser.value?.email?.trim()?.charAt(0)?.toUpperCase() || '?')
const portfolioId = shallowRef<string | null>(null)
const authLoading = shallowRef(true)
const authError = shallowRef('')
const dataLoading = shallowRef(false)
const quoteLoading = shallowRef(false)
const quoteError = shallowRef('')
const quoteUpdatedAt = shallowRef('')
const quoteDataDates = shallowRef<Record<string, string>>({})
const quoteSources = shallowRef<Record<string, string>>({})
const quoteSourceKeys = shallowRef<Record<string, QuoteSourceKey>>({})
const quoteStatuses = shallowRef<Record<string, 'available' | 'unavailable'>>({})
const quoteSourcePreferenceState = useCloudPreference<QuoteSourcePreferenceState>(createDefaultQuoteSourcePreferences)
const {
  value: quoteSourcePreferences,
  loading: quoteSourcePreferenceLoading,
  saving: quoteSourcePreferenceSaving,
  persistence: quoteSourcePreferencePersistence,
  message: quoteSourcePreferenceMessage,
  error: quoteSourcePreferenceError,
} = quoteSourcePreferenceState
const aiPreferenceState = useCloudPreference<AiPreferenceState>(createDefaultAiPreferences)
const {
  value: aiPreferences,
  loading: aiPreferenceLoading,
  saving: aiPreferenceSaving,
  persistence: aiPreferencePersistence,
  message: aiPreferenceMessage,
  error: aiPreferenceError,
} = aiPreferenceState
const displayCurrency = shallowRef<Currency>('TWD')
const savedDisplayCurrency = shallowRef<Currency>('TWD')
const exchangeRate = shallowRef<ExchangeRateData | null>(null)
const exchangeRateLoading = shallowRef(false)
const exchangeRateError = shallowRef('')
const exchangeRateAutoRefreshAttempted = shallowRef(false)
const displayCurrencySaving = shallowRef(false)
const displayCurrencyError = shallowRef('')
const savingTrade = shallowRef(false)
const savingCashDividend = shallowRef(false)
const savingCorporateEvent = shallowRef(false)
const settingInitialPortfolio = shallowRef(false)
const isPreviewPortfolio = shallowRef(true)
const portfolio = shallowRef<PortfolioState>(demoPortfolio)
const initialPortfolio = shallowRef<PortfolioState | null>(null)
const initialPortfolioDate = shallowRef<string | null>(null)
const ledgerVersion = shallowRef(0)
const initialPortfolioVersion = shallowRef(0)
const marketPrices = shallowRef<Record<string, number>>({ ...demoPrices })
const transactions = shallowRef<TransactionRecord[]>([])
const cashDividends = shallowRef<CashDividend[]>([])
const corporateEvents = shallowRef<CorporateEvent[]>([])
const showTradeForm = shallowRef(false)
const showCashDividendForm = shallowRef(false)
const showCorporateEventForm = shallowRef(false)
const editingInitialPortfolio = shallowRef(false)
const editingTransactionId = shallowRef<string | null>(null)
const processingTransactionId = shallowRef<string | null>(null)
const editingCashDividendId = shallowRef<string | null>(null)
const processingCashDividendId = shallowRef<string | null>(null)
const editingCorporateEventId = shallowRef<string | null>(null)
const processingCorporateEventId = shallowRef<string | null>(null)
const tradeError = shallowRef('')
const tradeSuccess = shallowRef('')
const cashDividendError = shallowRef('')
const cashDividendSuccess = shallowRef('')
const corporateEventError = shallowRef('')
const corporateEventSuccess = shallowRef('')
const journalEntries = shallowRef<JournalEntry[]>([])
const journalLoading = shallowRef(false)
const journalSaving = shallowRef(false)
const journalError = shallowRef('')
const journalSuccess = shallowRef('')
const editingJournalId = shallowRef<string | null>(null)
const deletingJournalId = shallowRef<string | null>(null)
const summarizingJournalId = shallowRef<string | null>(null)
const goals = shallowRef<Goal[]>(demoGoals)
const goalLoading = shallowRef(false)
const goalSaving = shallowRef(false)
const goalError = shallowRef('')
const goalSuccess = shallowRef('')
const showGoalForm = shallowRef(false)
const editingGoalId = shallowRef<string | null>(null)
const deletingGoalId = shallowRef<string | null>(null)
const watchConditions = shallowRef<WatchCondition[]>(demoWatchConditions)
const watchLoading = shallowRef(false)
const watchSaving = shallowRef(false)
const watchError = shallowRef('')
const watchSuccess = shallowRef('')
const showWatchForm = shallowRef(false)
const updatingWatchConditionId = shallowRef<string | null>(null)
const todayConclusion = shallowRef<TodayConclusion>({ ...defaultTodayConclusion })
const todayConclusionLoading = shallowRef(false)
const todayConclusionError = shallowRef('')
const dailyDataStatus = shallowRef<DailyDataStatus | null>(null)
const dailyDataStatusLoading = shallowRef(false)
const dailyDataStatusError = shallowRef('')
const newsArticles = shallowRef<NewsArticle[]>([])
const newsSummary = shallowRef<NewsSummary>({ ...defaultNewsSummary })
const newsLoading = shallowRef(false)
const newsError = shallowRef('')
const newsFetchedAt = shallowRef('')
const assetSnapshots = shallowRef<AssetSnapshot[]>([])
const snapshotLoading = shallowRef(false)
const snapshotError = shallowRef('')
const snapshotRange = shallowRef(snapshotDateRange(30))
let snapshotRequestId = 0
const journalForm = reactive({
  entryDate: '',
  content: '',
  market: '' as Market | '',
  symbol: '',
})
const journalEntrySelect = 'id, entry_date, content, ai_summary, market, symbol, created_at, updated_at'
const legacyJournalEntrySelect = 'id, entry_date, content, ai_summary, created_at, updated_at'

type ModuleKey = LayoutModuleKey
type RouteSection = 'today' | ModuleKey | 'technical-analysis' | 'account' | 'admin' | 'stock'

const route = useRoute()
const routeSection = computed<RouteSection>(() => {
  const section = route.path.split('/').filter(Boolean)[0]
  const validSections: RouteSection[] = ['news', 'portfolio', 'goals', 'snapshots', 'transactions', 'notes', 'attention', 'market', 'technical-analysis', 'account', 'admin', 'stock']
  return validSections.includes(section as RouteSection) ? section as RouteSection : 'today'
})

const routePageMeta = computed(() => {
  const pages: Record<RouteSection, { kicker: string; title: string; description: string }> = {
    today: { kicker: '今日一覽', title: '今天，先看看自己的投資。', description: '把投資狀態、生活目標和市場背景放在一起，慢慢看就好。' },
    news: { kicker: '新聞整理', title: '今天有哪些消息值得看？', description: '只留下和持股有關的背景，想多看再展開。' },
    portfolio: { kicker: '我的投資', title: '我的投資，現在是什麼樣子？', description: '看持股、現金和未實現損益，先掌握現況。' },
    goals: { kicker: '生活目標', title: '投資是為了生活裡的哪些事？', description: '記下想靠近的目標，定期看看現在走到哪裡。' },
    snapshots: { kicker: '資產快照', title: '讓每天的變化留下來。', description: '用時間線回看資產位置，不用追著每一天的起伏跑。' },
    transactions: { kicker: '交易紀錄', title: '把做過的交易記在這裡。', description: '記下買進、賣出和當時的想法，之後比較容易回頭看。' },
    notes: { kicker: '投資筆記', title: '把當下的想法留給未來的自己。', description: '今天沒有交易也可以寫，觀察和感受都值得留下。' },
    attention: { kicker: '需要留意', title: '哪些事想提醒自己回來看？', description: '設定一個條件，等每日收盤資料出現時再回來確認。' },
    market: { kicker: '市場背景', title: '今天的市場大概是什麼天氣？', description: '看主要指標和資料日期，先了解背景，再決定要不要做什麼。' },
    'technical-analysis': { kicker: '技術分析', title: '把價格的變化攤開來看。', description: '用日、週、月線和常見指標觀察歷史資料，最多比較三個標的。' },
    stock: { kicker: '個股詳情', title: '把一檔標的看完整。', description: '查價格、持倉、筆記和交易紀錄，資料各自標示日期與來源。' },
    account: { kicker: '我的帳號', title: '帳號和資料，都在這裡看。', description: '確認登入、帳號狀態，並調整你的個人偏好。' },
    admin: { kicker: '管理帳號與系統', title: '管理帳號和系統設定。', description: '只處理使用權限與運作狀態，不查看投資內容。' },
  }
  return pages[routeSection.value]
})

const stockSelection = computed(() => stockSelectionFromPath(route.path))
const stockRouteInvalid = computed(() => routeSection.value === 'stock' && route.path !== '/stock' && !stockSelection.value)
const stockDetailPreferences = computed(() => quoteSourcePreferences.value)
const {
  quote: stockDetailQuote,
  loading: stockDetailQuoteLoading,
  error: stockDetailQuoteError,
  refresh: refreshStockDetailQuote,
} = useStockDetail(stockSelection, stockDetailPreferences)

const pageKicker = computed(() => routeSection.value === 'today'
  ? todayLabel.value
  : `投資日誌・${routePageMeta.value.kicker}`)

// 「更多」收合了好幾個子頁面，只靠分頁列本身的「更多」兩個字，
// 使用者在子頁面之間切換時完全看不出目前在看哪一個，只能回去看內文最上面那行小字。
// 這裡讓分頁列在子頁面裡直接改標成「更多｜XX」，跟下拉選單裡的醒目樣式互相對應。
const moreMenuSections: RouteSection[] = ['news', 'snapshots', 'transactions', 'attention', 'technical-analysis', 'account', 'admin']
const isMoreSectionActive = computed(() => moreMenuSections.includes(routeSection.value))
const moreSummaryLabel = computed(() => isMoreSectionActive.value ? `更多｜${routePageMeta.value.kicker}` : '更多')

type LayoutOption = LayoutPreset | SavedLayout
const defaultLayouts = createDefaultLayouts()
const layoutCatalog = shallowRef<LayoutOption[]>(defaultLayouts)
const activeLayoutId = shallowRef(defaultLayouts[0].id)
const activeLayoutConfig = shallowRef<LayoutConfig>(cloneLayoutConfig(defaultLayouts[0].config))
const {
  loading: layoutLoading,
  saving: layoutSaving,
  persistence: layoutPersistence,
  message: layoutMessage,
  error: layoutError,
} = useSyncStatus()
const isLayoutEditing = shallowRef(false)
const draggedModule = shallowRef<ModuleKey | null>(null)
const dropTargetModule = shallowRef<ModuleKey | null>(null)
const theme = shallowRef<'light' | 'dark'>('light')
const moreMenuOpen = shallowRef(false)
const accountMenuOpen = shallowRef(false)
const moreSummaryRef = shallowRef<HTMLElement | null>(null)
const morePanelStyle = shallowRef<Record<string, string>>({})
// 手機版的分頁列改成橫向捲動之後，「更多」的下拉選單如果還是用絕對定位、
// 掛在捲動容器裡面，會被 overflow-x 一起裁切掉（連帶把它的垂直方向也裁掉）。
// 所以手機版改成量出按鈕在畫面上的實際位置，用 position: fixed 貼齊按鈕下方，
// 這樣選單才不會被捲動範圍吃掉；桌機維持原本 CSS 的絕對定位，不受影響。
function updateMorePanelPosition(): void {
  if (typeof window === 'undefined' || !moreSummaryRef.value || window.innerWidth > 720) {
    morePanelStyle.value = {}
    return
  }
  const rect = moreSummaryRef.value.getBoundingClientRect()
  morePanelStyle.value = {
    position: 'fixed',
    top: `${Math.round(rect.bottom + 8)}px`,
    right: `${Math.round(window.innerWidth - rect.right)}px`,
  }
}

function closeMoreMenu(): void {
  moreMenuOpen.value = false
}

function handleMoreMenuHover(open: boolean): void {
  // 手機版的面板是 fixed，觸控／響應式點擊不應再由 hover 事件反向關閉它。
  if (typeof window !== 'undefined' && window.innerWidth <= 720) return
  moreMenuOpen.value = open
}

function toggleMoreMenu(): void {
  if (!moreMenuOpen.value) updateMorePanelPosition()
  moreMenuOpen.value = !moreMenuOpen.value
}

function closeAccountMenu(): void {
  accountMenuOpen.value = false
}

function toggleAccountMenu(): void {
  accountMenuOpen.value = !accountMenuOpen.value
}

// 頭部的快速切換鈕：略過「跟隨系統」，直接在淺色／深色之間切換，
// 跟「我的帳號」頁面裡的主題偏好共用同一套保存邏輯（本機／雲端）。
function toggleThemeQuick(): void {
  void saveThemePreference(theme.value === 'dark' ? 'light' : 'dark')
}

async function handleSignOutFromMenu(): Promise<void> {
  closeAccountMenu()
  await signOut()
}

// 針對第一次使用的人，在畫面上直接標出主要導覽、更多功能、版面調整、深淺色和帳號
// 幾個進入點；每個提示框都要按「下一步」才會換下一個，且同一台裝置只自動出現一次
// （用 hasSeenOnboardingTour 判斷），之後想再看可以在帳號選單裡「重新開始導覽」。
const {
  currentStep: onboardingStep,
  stepIndex: onboardingStepIndex,
  totalSteps: onboardingTotalSteps,
  targetRect: onboardingTargetRect,
  start: startOnboardingTour,
  next: nextOnboardingStep,
  prev: prevOnboardingStep,
  skip: skipOnboardingTour,
} = useOnboardingTour()

function restartOnboardingTour(): void {
  closeAccountMenu()
  startOnboardingTour()
}

let scrollTriggerCleanup: (() => void) | null = null
let scrollTriggerRefresh: (() => void) | null = null
let parallaxPanel: HTMLElement | null = null

const selectedLayout = computed(() => layoutCatalog.value.find((layout) => layout.id === activeLayoutId.value) ?? null)
const layoutDirty = computed(() => !selectedLayout.value || JSON.stringify(activeLayoutConfig.value) !== JSON.stringify(selectedLayout.value.config))
const layoutStorageLabel = computed(() => layoutPersistence.value === 'cloud' ? '登入後・雲端保存' : '目前裝置保存')
const quoteSourcePreferenceStorageLabel = computed(() => quoteSourcePreferencePersistence.value === 'cloud' ? '登入後・雲端保存' : '目前裝置保存')
const aiPreferenceStorageLabel = computed(() => aiPreferencePersistence.value === 'cloud' ? '登入後・雲端保存' : '目前裝置保存')

const quoteSourcePreferenceStorageKey = (userId: string | null): string =>
  `investment-journal-quote-source-preferences${userId ? `-${userId}` : ''}`

const quoteSourcePreferenceHandlers: CloudPreferenceHandlers<QuoteSourcePreferenceState> = {
  readLocal(userId) {
    try {
      const raw = JSON.parse(window.localStorage.getItem(quoteSourcePreferenceStorageKey(userId)) ?? 'null')
      return normalizeQuoteSourcePreferences(raw)
    } catch {
      return createDefaultQuoteSourcePreferences()
    }
  },
  persistLocal(userId, value) {
    try {
      window.localStorage.setItem(quoteSourcePreferenceStorageKey(userId), JSON.stringify(value))
    } catch {
      // Keep the current preference in memory when local storage is unavailable.
    }
  },
  async readCloud(userId) {
    if (!supabase) return null
    const { data, error } = await supabase
      .from('user_quote_preferences')
      .select('tw_source_order, us_source_order')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw error
    return data ? normalizeQuoteSourcePreferences(data) : null
  },
  async writeCloud(userId, value) {
    if (!supabase) throw new Error('Supabase 尚未設定')
    const { error } = await supabase
      .from('user_quote_preferences')
      .upsert({
        user_id: userId,
        tw_source_order: value.TW,
        us_source_order: value.US,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })
    if (error) throw error
  },
  isCloudAvailable: () => Boolean(supabase),
}

function loadLocalQuoteSourcePreferences(userId: string | null): void {
  quoteSourcePreferenceState.loadLocal(quoteSourcePreferenceHandlers, userId)
}

async function loadCloudQuoteSourcePreferences(userId: string): Promise<void> {
  await quoteSourcePreferenceState.loadCloud(
    quoteSourcePreferenceHandlers,
    userId,
    '雲端來源順序目前讀不到，先使用這台裝置的設定。',
  )
}

async function saveQuoteSourcePreferences(next: QuoteSourcePreferenceState): Promise<void> {
  await quoteSourcePreferenceState.save(
    quoteSourcePreferenceHandlers,
    currentUser.value?.id ?? null,
    normalizeQuoteSourcePreferences(next),
    {
      success: '行情來源順序已保存；只影響 fallback 順序。',
      error: '雲端保存不了，已先保存在這台裝置；新順序仍會套用。',
    },
  )
  await loadMarketPrices(portfolio.value)
}

const aiPreferenceStorageKey = (userId: string | null): string =>
  `investment-journal-ai-preferences${userId ? `-${userId}` : ''}`

const aiPreferenceHandlers: CloudPreferenceHandlers<AiPreferenceState> = {
  readLocal(userId) {
    try {
      const raw = JSON.parse(window.localStorage.getItem(aiPreferenceStorageKey(userId)) ?? 'null')
      return normalizeAiPreferences(raw)
    } catch {
      return createDefaultAiPreferences()
    }
  },
  persistLocal(userId, value) {
    try {
      window.localStorage.setItem(aiPreferenceStorageKey(userId), JSON.stringify(value))
    } catch {
      // Keep the current preference in memory when local storage is unavailable.
    }
  },
  async readCloud(userId) {
    if (!supabase) return null
    const { data, error } = await supabase
      .from('user_ai_preferences')
      .select('account_summary_level, account_summary_format, portfolio_summary_level, portfolio_summary_format, include_journal_notes')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw error
    return data ? normalizeAiPreferences(data) : null
  },
  async writeCloud(userId, value) {
    if (!supabase) throw new Error('Supabase 尚未設定')
    const { error } = await supabase
      .from('user_ai_preferences')
      .upsert({
        user_id: userId,
        account_summary_level: value.accountLength,
        account_summary_format: value.accountFormat,
        portfolio_summary_level: value.portfolioLength,
        portfolio_summary_format: value.portfolioFormat,
        include_journal_notes: value.includeJournalNotes,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })
    if (error) throw error
  },
  isCloudAvailable: () => Boolean(supabase),
}

function loadLocalAiPreferences(userId: string | null): void {
  aiPreferenceState.loadLocal(aiPreferenceHandlers, userId)
}

async function loadCloudAiPreferences(userId: string): Promise<void> {
  await aiPreferenceState.loadCloud(
    aiPreferenceHandlers,
    userId,
    '雲端 AI 偏好目前讀不到，先使用這台裝置的設定。',
  )
}

async function saveAiPreferences(next: AiPreferenceState): Promise<void> {
  await aiPreferenceState.save(
    aiPreferenceHandlers,
    currentUser.value?.id ?? null,
    normalizeAiPreferences(next),
    {
      success: 'AI 偏好已保存；新的整理會依這些設定產生。',
      error: '雲端保存不了，已先保存在這台裝置；新設定仍會套用。',
    },
  )
  await Promise.all([loadTodayConclusion(), loadNewsSummary()])
}

async function aiRequestHeaders(): Promise<Record<string, string>> {
  if (!supabase) throw new Error('請先用 Google 登入。')
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) throw new Error('登入狀態已變更，請重新登入。')
  return { Authorization: `Bearer ${data.session.access_token}` }
}

function moduleOrderIndex(key: ModuleKey): number {
  const index = activeLayoutConfig.value.order.indexOf(key)
  return index === -1 ? 0 : index
}

function moduleStyle(key: ModuleKey): { order: number; gridColumn: string } {
  return {
    order: moduleOrderIndex(key),
    gridColumn: activeLayoutConfig.value.widths[key] === 'half' ? 'span 6' : '1 / -1',
  }
}

function shouldRenderModule(key: ModuleKey): boolean {
  return routeSection.value === 'today'
    ? activeLayoutConfig.value.visible.includes(key)
    : routeSection.value === key
}

function localLayoutStorageKey(userId: string | null): string {
  return userId ? `${layoutStorageKey}:${userId}` : layoutStorageKey
}

interface LocalLayoutState {
  activeLayoutId?: string
  draft?: unknown
  saved?: unknown[]
}

function readLocalLayoutState(userId: string | null): { saved: SavedLayout[]; activeId: string; draft: LayoutConfig | null } {
  try {
    const raw = JSON.parse(window.localStorage.getItem(localLayoutStorageKey(userId)) ?? 'null') as LocalLayoutState | null
    const saved = Array.isArray(raw?.saved)
      ? raw.saved.map(parseSavedLayoutRow).filter((layout): layout is SavedLayout => Boolean(layout))
      : []
    const catalog = [...defaultLayouts, ...saved]
    const activeId = typeof raw?.activeLayoutId === 'string' && catalog.some((layout) => layout.id === raw.activeLayoutId)
      ? raw.activeLayoutId
      : defaultLayouts[0].id
    let draft = normalizeLayoutConfig(raw?.draft)

    if (!raw?.draft) {
      const legacyOrder = JSON.parse(window.localStorage.getItem(legacyLayoutStorageKey) ?? 'null')
      if (Array.isArray(legacyOrder)) draft = normalizeLayoutConfig({ order: legacyOrder, visible: defaultLayouts[0].config.visible, widths: defaultLayouts[0].config.widths })
    }

    return { saved, activeId, draft }
  } catch {
    return { saved: [], activeId: defaultLayouts[0].id, draft: null }
  }
}

function persistLocalLayoutState(userId: string | null): void {
  try {
    const saved = layoutCatalog.value.filter((layout): layout is SavedLayout => layout.kind === 'saved')
    window.localStorage.setItem(localLayoutStorageKey(userId), JSON.stringify({
      activeLayoutId: activeLayoutId.value,
      draft: activeLayoutConfig.value,
      saved,
    }))
  } catch {
    // Ignore unavailable local storage and keep the current layout in memory.
  }
}

function applyLayout(layout: LayoutOption, draft: LayoutConfig | null = null): void {
  activeLayoutId.value = layout.id
  activeLayoutConfig.value = cloneLayoutConfig(draft ?? layout.config)
  persistLocalLayoutState(currentUser.value?.id ?? null)
  void nextTick().then(() => scrollTriggerRefresh?.())
}

function loadLocalLayouts(userId: string | null): void {
  const local = readLocalLayoutState(userId)
  layoutCatalog.value = [...defaultLayouts, ...local.saved]
  const selected = layoutCatalog.value.find((layout) => layout.id === local.activeId) ?? defaultLayouts[0]
  activeLayoutId.value = selected.id
  activeLayoutConfig.value = cloneLayoutConfig(local.draft ?? selected.config)
  layoutPersistence.value = 'local'
}

async function loadCloudLayouts(userId: string): Promise<void> {
  if (!supabase) {
    loadLocalLayouts(userId)
    return
  }

  layoutLoading.value = true
  layoutError.value = ''
  try {
    const { data, error } = await supabase
      .from('user_layouts')
      .select('id, name, layout, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
    if (error) throw error
    const saved = (data ?? []).map(parseSavedLayoutRow).filter((layout): layout is SavedLayout => Boolean(layout))
    layoutCatalog.value = [...defaultLayouts, ...saved]
    const local = readLocalLayoutState(userId)
    const selected = layoutCatalog.value.find((layout) => layout.id === local.activeId) ?? defaultLayouts[0]
    activeLayoutId.value = selected.id
    activeLayoutConfig.value = cloneLayoutConfig(selected.config)
    layoutPersistence.value = 'cloud'
  } catch {
    layoutError.value = '雲端版面目前讀不到，先使用這台裝置的保存內容。'
    loadLocalLayouts(userId)
  } finally {
    layoutLoading.value = false
  }
}

function handleLayoutSelect(id: string): void {
  const target = layoutCatalog.value.find((layout) => layout.id === id)
  if (!target) return
  if (layoutDirty.value && !window.confirm('目前有尚未保存的版面調整，要切換嗎？')) return
  layoutMessage.value = ''
  layoutError.value = ''
  applyLayout(target)
}

function handleLayoutToggle(key: ModuleKey, visible: boolean): void {
  const next = setLayoutVisibility(activeLayoutConfig.value, key, visible)
  // setLayoutVisibility silently drops the module once `visible` is already at the cap.
  // LayoutEditor disables the checkbox before this can normally fire (see isVisibilityLocked there)
  // — this is a defensive fallback so a rejected toggle still surfaces an explanation instead of
  // failing without one (see the bug report: "勾選之後保存...並沒有出現這幾個版面").
  if (visible && !next.visible.includes(key)) {
    layoutError.value = `已顯示滿 ${maxVisibleModules} 個區塊，請先取消勾選其他項目，再勾選這一個。`
    return
  }
  updateActiveLayout(next)
  layoutMessage.value = ''
  layoutError.value = ''
}

function handleLayoutMove(key: ModuleKey, offset: number): void {
  updateActiveLayout(moveLayoutModule(activeLayoutConfig.value, key, offset))
  layoutMessage.value = ''
}

function handleLayoutWidth(key: ModuleKey, width: LayoutWidth): void {
  updateActiveLayout(setLayoutWidth(activeLayoutConfig.value, key, width))
  layoutMessage.value = ''
}

function createLocalLayoutId(): string {
  return `local-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`
}

async function saveLayoutRecord(name: string, id: string | null = null): Promise<SavedLayout> {
  const normalizedName = normalizeLayoutName(name)
  const config = cloneLayoutConfig(activeLayoutConfig.value)
  const now = new Date().toISOString()
  const duplicateLocalName = layoutCatalog.value.some((layout) => layout.kind === 'saved' && layout.name === normalizedName && layout.id !== id)
  if (layoutPersistence.value === 'local' && duplicateLocalName) throw new Error('版面名稱已存在。')

  if (layoutPersistence.value === 'cloud' && supabase && currentUser.value) {
    const request = id
      ? supabase
          .from('user_layouts')
          .update({ name: normalizedName, layout: config, updated_at: now })
          .eq('id', id)
          .eq('user_id', currentUser.value.id)
      : supabase
          .from('user_layouts')
          .insert({ user_id: currentUser.value.id, name: normalizedName, layout: config })
    const { data, error } = await request.select('id, name, layout, updated_at').single()
    if (error) throw error
    const saved = parseSavedLayoutRow(data)
    if (!saved) throw new Error('版面資料格式無效。')
    return saved
  }

  return {
    id: id ?? createLocalLayoutId(),
    name: normalizedName,
    description: '我的保存版面',
    kind: 'saved',
    config,
    updatedAt: now,
  }
}

function commitSavedLayout(saved: SavedLayout, message: string): void {
  const savedLayouts = layoutCatalog.value.filter((layout): layout is SavedLayout => layout.kind === 'saved')
  const nextSaved = savedLayouts.some((layout) => layout.id === saved.id)
    ? savedLayouts.map((layout) => layout.id === saved.id ? saved : layout)
    : [saved, ...savedLayouts]
  layoutCatalog.value = [...defaultLayouts, ...nextSaved]
  applyLayout(saved)
  layoutMessage.value = message
  layoutError.value = ''
}

async function handleSaveLayout(name: string): Promise<void> {
  await runLayoutSave(async () => commitSavedLayout(await saveLayoutRecord(name), '新版面已保存。'))
}

async function handleDuplicateLayout(name: string): Promise<void> {
  await runLayoutSave(async () => commitSavedLayout(await saveLayoutRecord(name), '版面副本已保存。'))
}

async function handleSaveCurrentLayout(name: string): Promise<void> {
  if (selectedLayout.value?.kind !== 'saved') return
  await runLayoutSave(async () => commitSavedLayout(await saveLayoutRecord(name, selectedLayout.value!.id), '版面調整已保存。'))
}

async function handleRenameLayout(name: string): Promise<void> {
  if (selectedLayout.value?.kind !== 'saved') return
  await runLayoutSave(async () => commitSavedLayout(await saveLayoutRecord(name, selectedLayout.value!.id), '版面名稱已更新。'))
}

async function runLayoutSave(action: () => Promise<void>): Promise<void> {
  layoutSaving.value = true
  layoutMessage.value = ''
  layoutError.value = ''
  try {
    await action()
  } catch {
    layoutError.value = '版面目前保存不了，請確認名稱沒有重複並稍後再試。'
  } finally {
    layoutSaving.value = false
  }
}

async function handleDeleteLayout(): Promise<void> {
  const target = selectedLayout.value
  if (!target || target.kind !== 'saved') return

  layoutSaving.value = true
  layoutMessage.value = ''
  layoutError.value = ''
  try {
    if (layoutPersistence.value === 'cloud' && supabase && currentUser.value) {
      const { error } = await supabase
        .from('user_layouts')
        .delete()
        .eq('id', target.id)
        .eq('user_id', currentUser.value.id)
      if (error) throw error
    }
    layoutCatalog.value = layoutCatalog.value.filter((layout) => layout.id !== target.id)
    const overview = layoutCatalog.value.find((layout) => layout.id === 'overview') ?? defaultLayouts[0]
    applyLayout(overview)
    layoutMessage.value = '版面已刪除，投資資料沒有受到影響。'
  } catch {
    layoutError.value = '版面目前刪除不了，請稍後再試。'
  } finally {
    layoutSaving.value = false
  }
}

function restoreDefaultLayout(): void {
  handleLayoutSelect('overview')
}

function updateActiveLayout(config: LayoutConfig): void {
  activeLayoutConfig.value = cloneLayoutConfig(config)
  persistLocalLayoutState(currentUser.value?.id ?? null)
  void nextTick().then(() => scrollTriggerRefresh?.())
}

function toggleLayoutEditing(): void {
  isLayoutEditing.value = !isLayoutEditing.value
  if (!isLayoutEditing.value) {
    draggedModule.value = null
    dropTargetModule.value = null
    resetDashboardPointer()
  }
}

function handleModuleDragStart(key: ModuleKey, event: DragEvent): void {
  if (!isLayoutEditing.value) return
  draggedModule.value = key
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', key)
  }
}

function handleModuleDragOver(key: ModuleKey, event: DragEvent): void {
  if (!isLayoutEditing.value || !draggedModule.value || draggedModule.value === key) return
  event.preventDefault()
  dropTargetModule.value = key
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
}

function handleModuleDrop(key: ModuleKey, event: DragEvent): void {
  event.preventDefault()
  const source = draggedModule.value
  if (!isLayoutEditing.value || !source || source === key) return

  const sourceIndex = activeLayoutConfig.value.order.indexOf(source)
  const targetIndex = activeLayoutConfig.value.order.indexOf(key)
  updateActiveLayout(moveLayoutModule(activeLayoutConfig.value, source, targetIndex - sourceIndex))
  draggedModule.value = null
  dropTargetModule.value = null
  void nextTick().then(() => scrollTriggerRefresh?.())
}

function moveModule(key: ModuleKey, offset: number): void {
  updateActiveLayout(moveLayoutModule(activeLayoutConfig.value, key, offset))
}

function handleModuleKeydown(key: ModuleKey, event: KeyboardEvent): void {
  if (!isLayoutEditing.value || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
  event.preventDefault()
  moveModule(key, event.key === 'ArrowUp' ? -1 : 1)
}

function handleModuleDragEnd(): void {
  draggedModule.value = null
  dropTargetModule.value = null
}

function handleDashboardPointer(event: MouseEvent): void {
  const target = event.target
  if (!(target instanceof Element)) return
  const panel = target.closest<HTMLElement>('[data-module-key]')
  if (!panel) return

  if (parallaxPanel && parallaxPanel !== panel) {
    parallaxPanel.style.removeProperty('--shadow-x')
    parallaxPanel.style.removeProperty('--shadow-y')
  }
  parallaxPanel = panel
  const bounds = panel.getBoundingClientRect()
  const x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 5
  const y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 5
  panel.style.setProperty('--shadow-x', `${x.toFixed(2)}px`)
  panel.style.setProperty('--shadow-y', `${y.toFixed(2)}px`)
}

function resetDashboardPointer(): void {
  parallaxPanel?.style.removeProperty('--shadow-x')
  parallaxPanel?.style.removeProperty('--shadow-y')
  parallaxPanel = null
}

async function setupScrollTrigger(): Promise<void> {
  scrollTriggerCleanup?.()
  scrollTriggerCleanup = null
  scrollTriggerRefresh = null
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const [{ gsap }, { ScrollTrigger }] = await Promise.all([
    import('gsap'),
    import('gsap/ScrollTrigger'),
  ])

  gsap.registerPlugin(ScrollTrigger)
  const panels = Array.from(document.querySelectorAll<HTMLElement>('[data-scroll-panel]'))
  if (panels.length === 0) return

  const context = gsap.context(() => {
    panels.forEach((panel) => {
      gsap.fromTo(
        panel,
        { autoAlpha: 0.82, rotateX: 1.8, y: 24, transformOrigin: '50% 0%' },
        {
          autoAlpha: 1,
          rotateX: 0,
          y: 0,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: panel,
            start: 'top 88%',
            end: 'top 54%',
            scrub: 0.65,
            invalidateOnRefresh: true,
          },
        },
      )
    })
  })

  scrollTriggerRefresh = () => ScrollTrigger.refresh()
  scrollTriggerCleanup = () => context.revert()
}

watch(() => route.fullPath, async () => {
  isLayoutEditing.value = false
  draggedModule.value = null
  dropTargetModule.value = null
  moreMenuOpen.value = false
  accountMenuOpen.value = false
  resetDashboardPointer()
  await nextTick()
  void setupScrollTrigger()
})

const hasForeignCurrency = computed(() =>
  portfolio.value.cash.USD > 0 || portfolio.value.holdings.some((holding) => holding.currency === 'USD'),
)

// Unlike `hasForeignCurrency` (today's holdings/cash only), the annualized
// return replays every historical trade, dividend, and corporate event, plus
// the frozen baseline holdings — any of which can be USD-denominated even
// after the current portfolio has gone back to all-TWD (e.g. a fully sold
// US position). Falling back to `hasForeignCurrency` here would silently
// convert those historical USD flows at 1:1 instead of refusing to compute.
const hasHistoricalForeignCurrency = computed(() => {
  if (hasForeignCurrency.value) return true
  if (initialPortfolio.value?.holdings.some((holding) => holding.currency === 'USD')) return true
  if (transactions.value.some((trade) => trade.currency === 'USD')) return true
  if (cashDividends.value.some((dividend) => dividend.currency === 'USD')) return true
  if (corporateEvents.value.some((event) => event.currency === 'USD')) return true
  return false
})

const effectiveUsdToTwd = computed(() => exchangeRate.value?.usdToTwd ?? null)

const quoteStaleKeys = computed(() => {
  const keys = new Set(portfolio.value.holdings.map((holding) => holdingKey(holding.market, holding.symbol)))
  return new Set([...keys].filter((key) => isDailyDataStale(quoteDataDates.value[key], {
    timeZone: key.startsWith('US:') ? 'America/New_York' : 'Asia/Taipei',
  })))
})

const quoteFreshnessMessage = computed(() => {
  if (quoteStaleKeys.value.size === 0) return ''

  const labels = [...quoteStaleKeys.value].map((key) => holdingNames[key] ?? key.split(':')[1] ?? key)
  return `有些行情日期比較早：${labels.join('、')}。`
})

const exchangeRateStale = computed(() =>
  Boolean(exchangeRate.value && isDailyDataStale(exchangeRate.value.rateDate)),
)

const newsFreshness = computed(() =>
  getTimestampFreshness(newsFetchedAt.value, NEWS_STALE_AFTER_MS),
)

const newsSummaryStale = computed(() => {
  if (!newsSummary.value.generatedAt) return newsArticles.value.length > 0

  return getTimestampFreshness(newsSummary.value.generatedAt, AI_STALE_AFTER_MS) === 'stale' ||
    isTimestampBefore(newsSummary.value.generatedAt, newsFetchedAt.value)
})

const newsFreshnessMessage = computed(() => {
  if (newsFreshness.value === 'stale') return '新聞資料已超過 6 小時，可能不是最新消息。'
  if (newsSummaryStale.value) return '新聞 AI 摘要日期比較早，請更新新聞後再閱讀。'
  return ''
})

const newsNeedsRefresh = computed(() =>
  newsFreshness.value === 'stale' || newsSummaryStale.value,
)

const latestExternalDataTimestamp = computed(() => [
  quoteUpdatedAt.value,
  exchangeRate.value?.fetchedAt ?? '',
  newsFetchedAt.value,
].filter(Boolean).sort().at(-1) ?? '')

const todayConclusionStale = computed(() => {
  if (!todayConclusion.value.generatedAt) return false

  return getTimestampFreshness(todayConclusion.value.generatedAt, AI_STALE_AFTER_MS) === 'stale' ||
    isTimestampBefore(todayConclusion.value.generatedAt, latestExternalDataTimestamp.value)
})

const todayConclusionSourcesStale = computed(() =>
  quoteStaleKeys.value.size > 0 || exchangeRateStale.value || newsFreshness.value === 'stale',
)

const todayConclusionFreshnessMessage = computed(() => {
  if (todayConclusionSourcesStale.value) return '有些資料日期比較早，AI 今日結論先不重新整理。'
  if (todayConclusionStale.value) return '這段結論是根據較早的資料整理，更新資料後會重新整理。'
  return ''
})

const portfolioRefreshLoading = computed(() => quoteLoading.value || exchangeRateLoading.value)

const portfolioSummary = computed<PortfolioSummary | null>(() => {
  const usdToTwd = effectiveUsdToTwd.value
  if ((displayCurrency.value === 'USD' || hasForeignCurrency.value) && usdToTwd === null) return null

  return calculatePortfolioSummary(portfolio.value, {
    displayCurrency: displayCurrency.value,
    prices: marketPrices.value,
    usdToTwd: usdToTwd ?? 1,
  })
})

const realizedPnlReport = computed(() => initialPortfolio.value
  ? calculateRealizedPnl(initialPortfolio.value, transactions.value, initialPortfolioDate.value, corporateEvents.value)
  : null)

const investmentReturnReport = computed(() => {
  const summary = portfolioSummary.value
  if (!initialPortfolio.value || !summary) return null

  const usdToTwd = effectiveUsdToTwd.value
  if (hasHistoricalForeignCurrency.value && usdToTwd === null) return null

  return calculateInvestmentReturn(
    initialPortfolio.value,
    transactions.value,
    cashDividends.value,
    corporateEvents.value,
    initialPortfolioDate.value,
    summary.stockValue,
    new Date().toISOString(),
    {
      displayCurrency: summary.displayCurrency,
      usdToTwd: usdToTwd ?? 1,
    },
  )
})

const stockDetailHolding = computed(() => {
  const selection = stockSelection.value
  if (!selection) return null
  const selectionKey = holdingKey(selection.market, selection.symbol)
  return portfolio.value.holdings.find((holding) =>
    holdingKey(holding.market, holding.symbol) === selectionKey,
  ) ?? null
})

const stockDetailName = computed(() => stockSelection.value
  ? holdingNames[holdingKey(stockSelection.value.market, stockSelection.value.symbol)] ?? null
  : null)

const stockDetailNotes = computed(() => stockSelection.value && currentUser.value
  ? filterJournalEntriesForStock(journalEntries.value, stockSelection.value)
  : [])

const stockDetailTransactions = computed(() => stockSelection.value && currentUser.value
  ? filterTransactionsForStock(transactions.value, stockSelection.value)
  : [])

const stockDetailSuggestions = computed(() => {
  const suggestions = new Map<string, { selection: StockSelection; label: string }>()
  for (const holding of portfolio.value.holdings) {
    const selection = { market: holding.market, symbol: holding.symbol }
    const key = holdingKey(selection.market, selection.symbol)
    suggestions.set(key, {
      selection,
      label: `${holdingNames[key] ?? selection.symbol} · ${selection.market}`,
    })
  }
  return [...suggestions.values()]
})

function openStockDetail(selection: StockSelection): void {
  void navigateTo(stockDetailPath(selection))
}

function scrollToTodayConclusionSource(id: string): void {
  void nextTick(() => {
    const element = document.getElementById(id)
    if (!element) return
    element.scrollIntoView({
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    })
  })
}

function openTodayConclusionSource(source: TodayConclusionSourceRef): void {
  if (source.sourceType === 'journal_note') {
    scrollToTodayConclusionSource(`journal-entry-${source.sourceId}`)
    return
  }

  const holding = /^holding:(TW|US):([A-Z0-9._-]{1,20})$/u.exec(source.sourceId)
  if (holding) {
    openStockDetail({ market: holding[1] as Market, symbol: holding[2] })
    return
  }

  scrollToTodayConclusionSource(source.sourceId === 'portfolio-cash-details' ? 'portfolio-cash-details' : 'portfolio-details')
}

const themePreferenceState = useCloudPreference<ThemePreference>(createDefaultThemePreference)
const {
  value: themePreference,
  loading: themePreferenceLoading,
  saving: themePreferenceSaving,
  persistence: themePreferencePersistence,
  message: themePreferenceMessage,
  error: themePreferenceError,
} = themePreferenceState
let themeMediaQuery: MediaQueryList | null = null

const themePreferenceStorageLabel = computed(() => themePreferencePersistence.value === 'cloud' ? '登入後・雲端保存' : '目前裝置保存')

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true
}

function resolveTheme(preference: ThemePreference): 'light' | 'dark' {
  return preference === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : preference
}

function applyThemeToDocument(preference: ThemePreference): void {
  theme.value = resolveTheme(preference)
  if (typeof document === 'undefined') return
  if (preference === 'system') {
    // Leave no explicit choice on the root so the stylesheet's own
    // prefers-color-scheme media query stays in charge, live.
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.classList.remove('theme-dark')
  } else {
    document.documentElement.setAttribute('data-theme', preference)
    document.documentElement.classList.toggle('theme-dark', preference === 'dark')
  }
}

function handleSystemThemeChange(): void {
  if (themePreference.value === 'system') theme.value = resolveTheme('system')
}

// Pre-account-sync visitors kept their choice under this single, global key.
const LEGACY_THEME_STORAGE_KEY = 'investment-journal-theme'
// Which signed-in user last resolved a theme on this device, so the next
// mount can paint their real preference immediately instead of flashing the
// system default while the session/cloud round-trip is still in flight.
const LAST_THEME_USER_STORAGE_KEY = 'investment-journal-last-theme-user'

const themePreferenceStorageKey = (userId: string): string => `investment-journal-theme-preference-${userId}`

function readLocalThemePreference(userId: string): ThemePreference {
  try {
    const stored = window.localStorage.getItem(themePreferenceStorageKey(userId))
    if (stored !== null) return normalizeThemePreference(stored)

    // One-time migration: adopt whatever this device had saved through the
    // old, pre-account header toggle rather than silently discarding it the
    // first time this user's per-account preference loads.
    const legacy = window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY)
    if (isThemePreference(legacy)) {
      window.localStorage.setItem(themePreferenceStorageKey(userId), legacy)
      window.localStorage.removeItem(LEGACY_THEME_STORAGE_KEY)
      return legacy
    }
    return createDefaultThemePreference()
  } catch {
    return createDefaultThemePreference()
  }
}

function persistLocalThemePreference(userId: string, value: ThemePreference): void {
  try {
    window.localStorage.setItem(themePreferenceStorageKey(userId), value)
  } catch {
    // Keep the current preference in memory when local storage is unavailable.
  }
}

function rememberLastThemeUser(userId: string): void {
  try {
    window.localStorage.setItem(LAST_THEME_USER_STORAGE_KEY, userId)
  } catch {
    // Best-effort only; the theme still resolves correctly once the session loads.
  }
}

const themePreferenceHandlers: CloudPreferenceHandlers<ThemePreference> = {
  readLocal: (userId) => userId ? readLocalThemePreference(userId) : createDefaultThemePreference(),
  persistLocal: (userId, value) => { if (userId) persistLocalThemePreference(userId, value) },
  async readCloud(userId) {
    if (!supabase) return null
    const { data, error } = await supabase
      .from('user_display_preferences')
      .select('theme_preference')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw error
    return data ? normalizeThemePreference(data) : null
  },
  async writeCloud(userId, value) {
    if (!supabase) throw new Error('Supabase 尚未設定')
    const { error } = await supabase
      .from('user_display_preferences')
      .upsert({ user_id: userId, theme_preference: value, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) throw error
  },
  isCloudAvailable: () => Boolean(supabase),
}

function resetThemePreferenceToSystem(): void {
  themePreferenceState.loadLocal(themePreferenceHandlers, null)
  applyThemeToDocument(themePreference.value)
}

function seedInitialThemePreference(): void {
  try {
    const lastUserId = window.localStorage.getItem(LAST_THEME_USER_STORAGE_KEY)
    if (lastUserId) {
      themePreferenceState.loadLocal(themePreferenceHandlers, lastUserId)
      applyThemeToDocument(themePreference.value)
      return
    }
  } catch {
    // Fall through to the system default below.
  }
  resetThemePreferenceToSystem()
}

async function loadCloudThemePreference(userId: string): Promise<void> {
  rememberLastThemeUser(userId)
  await themePreferenceState.loadCloud(
    themePreferenceHandlers,
    userId,
    '雲端主題偏好目前讀不到，先使用這台裝置的設定。',
  )
  applyThemeToDocument(themePreference.value)
}

async function saveThemePreference(next: ThemePreference): Promise<void> {
  applyThemeToDocument(next)
  await themePreferenceState.save(
    themePreferenceHandlers,
    currentUser.value?.id ?? null,
    next,
    {
      success: '主題偏好已保存。',
      error: '雲端保存不了，已先保存在這台裝置；新主題仍會套用。',
    },
  )
}

const quoteSourceLabel = computed(() => {
  const sources = [...new Set(Object.values(quoteSources.value))]
  return sources.length > 0 ? sources.join('、') : '多來源行情'
})

function formatQuoteDataDate(value: string | undefined): string {
  if (!value) return '尚未取得'
  return new Intl.DateTimeFormat('zh-TW', {
    dateStyle: 'medium',
    timeZone: 'Asia/Taipei',
  }).format(new Date(`${value}T00:00:00+08:00`))
}

function quoteSourceStatus(key: string): string {
  if (quoteStatuses.value[key] === 'unavailable') return '目前不可用'

  const sourceKey = quoteSourceKeys.value[key]
  if (!sourceKey) return '尚未取得'

  const market = key.startsWith('TW:') ? 'TW' : 'US'
  return sourceOrderForMarket(market, quoteSourcePreferences.value)[0] === sourceKey
    ? '主要來源'
    : 'fallback'
}

// 示範模式的現價／損益是寫死的範例數字，從未真的打過報價 API，
// 所以「行情來源」「資料日期」不能沿用「尚未取得」——那個字樣是給
// 「已登入、但這次查詢失敗」用的錯誤狀態，混在示範資料上會讓人以為資料出錯。
function holdingQuoteSourceLabel(key: string): string {
  if (isPreviewPortfolio.value) return '示範資料'
  return `${quoteSources.value[key] ?? '尚未取得'} · ${quoteSourceStatus(key)}`
}

function holdingQuoteDateLabel(key: string): string {
  if (isPreviewPortfolio.value) return '示範資料，非即時行情'
  return formatQuoteDataDate(quoteDataDates.value[key])
}

const currentTransactionCount = computed(() =>
  transactions.value.filter((transaction) => transaction.status !== 'superseded').length,
)

const transactionCountLabel = computed(() =>
  currentTransactionCount.value > 0 ? `${currentTransactionCount.value} 筆` : '還沒有',
)

const currentCashDividendCount = computed(() =>
  cashDividends.value.filter((dividend) => dividend.status !== 'superseded').length,
)

const cashDividendCountLabel = computed(() =>
  currentCashDividendCount.value > 0 ? `${currentCashDividendCount.value} 筆` : '還沒有',
)

const currentCorporateEventCount = computed(() =>
  corporateEvents.value.filter((event) => event.status !== 'superseded').length,
)

const corporateEventCountLabel = computed(() =>
  currentCorporateEventCount.value > 0 ? `${currentCorporateEventCount.value} 筆` : '還沒有',
)

const editingTransaction = computed(() =>
  transactions.value.find((transaction) => transaction.id === editingTransactionId.value && transaction.status !== 'superseded' && transaction.status !== 'voided') ?? null,
)

const editingCashDividend = computed(() =>
  cashDividends.value.find((dividend) => dividend.id === editingCashDividendId.value && dividend.status !== 'superseded' && dividend.status !== 'voided') ?? null,
)

const editingCorporateEvent = computed(() =>
  corporateEvents.value.find((event) => event.id === editingCorporateEventId.value && event.status !== 'superseded' && event.status !== 'voided') ?? null,
)

const goalCountLabel = computed(() =>
  goals.value.length > 0 ? `${goals.value.length} 個` : '還沒有',
)

const watchCountLabel = computed(() =>
  watchConditions.value.length > 0 ? `${watchConditions.value.length} 筆` : '還沒有',
)

const editingGoal = computed(() =>
  goals.value.find((goal) => goal.id === editingGoalId.value) ?? null,
)

const formatMoney = (value: number, currency: Currency): string =>
  `${currency === 'TWD' ? 'NT$' : 'US$'} ${Math.round(value).toLocaleString('en-US')}`

const currencyLabel = (currency: Currency): string =>
  currency === 'TWD' ? '台幣（TWD）' : '美元（USD）'

const formatExchangeRate = (value: number): string => value.toFixed(4)

const formatSignedMoney = (value: number, currency: Currency): string =>
  `${value >= 0 ? '+' : '−'}${formatMoney(Math.abs(value), currency)}`

const formatPercent = (value: number | null): string =>
  value === null ? '—' : `${(value * 100).toFixed(1)}%`

function dailyStatusLabel(status: DailyDataStatusValue): string {
  return {
    pending: '整理中',
    success: '已完成',
    partial: '完成一部分',
    failed: '這次失敗',
    skipped: '這次略過',
  }[status]
}

const allocationColors = [
  'var(--sky)',
  'var(--leaf)',
  'var(--terracotta)',
  'oklch(0.58 0.09 285)',
  'oklch(0.55 0.08 190)',
] as const

function allocationColor(index: number): string {
  return allocationColors[index % allocationColors.length]
}

function pieSlicePath(startRatio: number, endRatio: number): string {
  const center = 110
  const radius = 109
  const span = endRatio - startRatio

  if (span >= 0.999999) {
    return `M ${center} 1 A 109 109 0 1 1 ${center} 219 A 109 109 0 1 1 ${center} 1 Z`
  }

  const startAngle = startRatio * Math.PI * 2 - Math.PI / 2
  const endAngle = endRatio * Math.PI * 2 - Math.PI / 2
  const startX = center + radius * Math.cos(startAngle)
  const startY = center + radius * Math.sin(startAngle)
  const endX = center + radius * Math.cos(endAngle)
  const endY = center + radius * Math.sin(endAngle)
  const largeArc = span > 0.5 ? 1 : 0

  return `M ${center} ${center} L ${startX} ${startY} A ${radius} ${radius} 0 ${largeArc} 1 ${endX} ${endY} Z`
}

const allocationSegments = computed(() => {
  const segments: Array<{
    key: string
    label: string
    href: string
    color: string
    path: string
  }> = []
  let start = 0
  const summary = portfolioSummary.value
  if (!summary) return segments

  for (const [index, holding] of summary.holdings.entries()) {
    const end = start + holding.allocation * 100
    const key = holdingKey(holding.market, holding.symbol)
    if (end > start) {
      segments.push({
        key,
        label: `${holdingNames[key] ?? holding.symbol} ${holding.symbol}`,
        href: stockDetailPath({ market: holding.market, symbol: holding.symbol }),
        color: allocationColor(index),
        path: pieSlicePath(start / 100, end / 100),
      })
    }
    start = end
  }

  const cashEnd = start + (summary.cashAllocation ?? 0) * 100
  if (cashEnd > start) {
    segments.push({
      key: 'cash',
      label: '可用現金',
      href: '#portfolio-cash-details',
      color: 'var(--sun)',
      path: pieSlicePath(start / 100, cashEnd / 100),
    })
  }

  return segments
})

const formatQuantity = (value: number): string =>
  value.toLocaleString('en-US', { maximumFractionDigits: 4 })

const formatTransactionDate = (value: string): string =>
  new Intl.DateTimeFormat('zh-TW', {
    dateStyle: 'short',
    timeStyle: 'short',
    hour12: false,
    timeZone: 'Asia/Taipei',
  }).format(new Date(value))

const formatJournalDate = (value: string): string =>
  new Intl.DateTimeFormat('zh-TW', {
    dateStyle: 'medium',
    timeZone: 'Asia/Taipei',
  }).format(new Date(`${value}T00:00:00+08:00`))

function aiJournalEntryIdsForToday(): string[] {
  if (!resolvePortfolioAiPreferences(aiPreferences.value).includeJournalNotes) return []
  // ponytail: latest eight notes keep the prompt bounded; expand only when note relevance becomes a real need.
  return journalEntries.value.slice(0, 8).map((entry) => entry.id)
}

function journalEntryLabel(id: string): string {
  const entry = journalEntries.value.find((item) => item.id === id)
  if (!entry) return `筆記 ${id.slice(0, 8)}（內容目前不在清單）`
  const preview = entry.content.trim().slice(0, 80)
  return `${formatJournalDate(entry.entryDate)} · ${preview}${entry.content.trim().length > 80 ? '…' : ''}`
}

function formatTodayLabel(): string {
  const parts = new Intl.DateTimeFormat('zh-TW', {
    weekday: 'long',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    timeZone: 'Asia/Taipei',
  }).formatToParts(new Date())
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ''

  return `${value('weekday')} · ${value('year')} 年 ${value('month')} 月 ${value('day')} 日`
}

function formatTodayShortLabel(): string {
  return new Intl.DateTimeFormat('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Taipei',
  }).format(new Date()).replaceAll('/', '.')
}

const todayLabel = formatTodayLabel()
const todayShortLabel = formatTodayShortLabel()

function todayInTaipei(): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Taipei',
  }).format(new Date())
}

function pricesForPortfolio(state: PortfolioState): Record<string, number> {
  const prices = { ...demoPrices }
  for (const holding of state.holdings) {
    const key = holdingKey(holding.market, holding.symbol)
    prices[key] ??= holding.averageCost
  }
  return prices
}

async function loadWatchTechnicalSeries(
  conditions: WatchCondition[],
): Promise<Record<string, TechnicalSeries>> {
  const keys = [...new Set(
    conditions
      .filter(needsTechnicalData)
      .map((condition) => holdingKey(condition.market, condition.symbol)),
  )]
  const seriesByKey: Record<string, TechnicalSeries> = {}

  for (let index = 0; index < keys.length; index += 3) {
    const batch = keys.slice(index, index + 3)
    try {
      const data = await $fetch<{
        series?: TechnicalSeries[]
      }>('/api/technical-analysis', {
        query: { symbols: batch.join(','), range: '1y' },
      })
      for (const series of data.series ?? []) seriesByKey[series.key] = series
    } catch {
      watchError.value = '部分技術資料目前讀不到，相關條件先顯示「尚未判定」。'
    }
  }

  return seriesByKey
}

function watchObservation(
  condition: WatchCondition,
  prices: Record<string, number>,
  dataDates: Record<string, string>,
  technicalSeries: Record<string, TechnicalSeries>,
  evaluatedAt: string,
): WatchConditionObservation {
  const key = holdingKey(condition.market, condition.symbol)
  const timeZone = condition.market === 'US' ? 'America/New_York' : 'Asia/Taipei'
  if (needsTechnicalData(condition)) {
    const series = technicalSeries[key]
    const metrics = series ? calculateWatchMetrics(series.bars) : null
    const values = metrics ? valuesForWatchRules(condition.rules, metrics) : condition.rules.map(() => null)
    return {
      values,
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
  prices: Record<string, number>,
  dataDates: Record<string, string>,
  evaluatedAt: string,
): Promise<void> {
  if (!supabase || !currentUser.value || watchConditions.value.length === 0) return

  const triggeredSymbols: string[] = []
  watchError.value = ''

  try {
    const technicalSeries = await loadWatchTechnicalSeries(watchConditions.value)
    for (const condition of watchConditions.value) {
      if (!condition.enabled) continue

      const evaluation = evaluateWatchCondition(condition, watchObservation(
        condition,
        prices,
        dataDates,
        technicalSeries,
        evaluatedAt,
      ))
      if (evaluation.next === condition) continue

      const { data, error } = await supabase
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
        .eq('user_id', currentUser.value.id)
        .select(watchConditionSelect)
        .single()

      if (error) throw error

      const savedCondition = parseWatchConditionRow(data)
      watchConditions.value = watchConditions.value.map((item) =>
        item.id === savedCondition.id ? savedCondition : item,
      )
      if (evaluation.event === 'triggered') triggeredSymbols.push(savedCondition.symbol)
    }

    if (triggeredSymbols.length > 0) {
      watchSuccess.value = triggeredSymbols.length === 1
        ? `${triggeredSymbols[0]} 的留意條件已成立，回「需要留意」看看。`
        : `${triggeredSymbols.length} 個留意條件已成立，回「需要留意」看看。`
    }
  } catch (error) {
    watchError.value = error instanceof Error ? error.message : '需要留意的條件目前無法更新'
  }
}

function resetPreviewState(): void {
  portfolioId.value = null
  isPreviewPortfolio.value = true
  portfolio.value = demoPortfolio
  initialPortfolio.value = null
  initialPortfolioDate.value = null
  ledgerVersion.value = 0
  initialPortfolioVersion.value = 0
  marketPrices.value = { ...demoPrices }
  displayCurrency.value = 'TWD'
  savedDisplayCurrency.value = 'TWD'
  exchangeRate.value = null
  exchangeRateError.value = ''
  displayCurrencyError.value = ''
  transactions.value = []
  cashDividends.value = []
  corporateEvents.value = []
  editingInitialPortfolio.value = false
  showTradeForm.value = false
  showCashDividendForm.value = false
  showCorporateEventForm.value = false
  editingTransactionId.value = null
  processingTransactionId.value = null
  editingCashDividendId.value = null
  processingCashDividendId.value = null
  editingCorporateEventId.value = null
  processingCorporateEventId.value = null
  cashDividendError.value = ''
  cashDividendSuccess.value = ''
  corporateEventError.value = ''
  corporateEventSuccess.value = ''
  quoteLoading.value = false
  quoteError.value = ''
  quoteUpdatedAt.value = ''
  quoteDataDates.value = {}
  quoteSources.value = {}
  quoteSourceKeys.value = {}
  quoteStatuses.value = {}
  exchangeRateAutoRefreshAttempted.value = false
  journalEntries.value = []
  journalError.value = ''
  journalSuccess.value = ''
  editingJournalId.value = null
  deletingJournalId.value = null
  summarizingJournalId.value = null
  journalForm.entryDate = todayInTaipei()
  journalForm.content = ''
  journalForm.market = ''
  journalForm.symbol = ''
  goals.value = demoGoals
  goalLoading.value = false
  goalError.value = ''
  goalSuccess.value = ''
  showGoalForm.value = false
  editingGoalId.value = null
  deletingGoalId.value = null
  watchConditions.value = demoWatchConditions
  watchLoading.value = false
  watchSaving.value = false
  watchError.value = ''
  watchSuccess.value = ''
  showWatchForm.value = false
  updatingWatchConditionId.value = null
  todayConclusion.value = { ...defaultTodayConclusion }
  todayConclusionError.value = ''
  dailyDataStatus.value = null
  dailyDataStatusLoading.value = false
  dailyDataStatusError.value = ''
  newsArticles.value = []
  newsSummary.value = { ...defaultNewsSummary }
  newsError.value = ''
  newsFetchedAt.value = ''
  assetSnapshots.value = []
  snapshotRequestId += 1
  snapshotRange.value = snapshotDateRange(30)
  snapshotLoading.value = false
  snapshotError.value = ''
}

async function loadMarketPrices(state: PortfolioState): Promise<void> {
  if (quoteLoading.value) return

  quoteError.value = ''

  const symbolKeys = [...new Set([
    ...state.holdings.map((holding) => holdingKey(holding.market, holding.symbol)),
    ...watchConditions.value.map((condition) => holdingKey(condition.market, condition.symbol)),
  ])].slice(0, 20)
  const holdingKeys = state.holdings.map((holding) => holdingKey(holding.market, holding.symbol))

  if (symbolKeys.length === 0) {
    marketPrices.value = pricesForPortfolio(state)
    quoteDataDates.value = {}
    quoteSources.value = {}
    quoteSourceKeys.value = {}
    quoteStatuses.value = {}
    quoteUpdatedAt.value = ''
    return
  }

  quoteLoading.value = true

  try {
    const symbols = symbolKeys.join(',')
    const data = await $fetch<{
      prices: Record<string, number>
      dataDates: Record<string, string>
      sources: Record<string, string>
      sourceKeys: Record<string, QuoteSourceKey>
      failed: string[]
      fetchedAt: string
    }>('/api/quotes', {
      query: {
        symbols,
        twSources: quoteSourcePreferences.value.TW.join(','),
        usSources: quoteSourcePreferences.value.US.join(','),
      },
    })

    const fallbackPrices = {
      ...pricesForPortfolio(state),
      ...marketPrices.value,
    }
    marketPrices.value = {
      ...fallbackPrices,
      ...data.prices,
    }
    quoteDataDates.value = { ...quoteDataDates.value, ...data.dataDates }
    quoteSources.value = {
      ...quoteSources.value,
      ...selectQuoteSources(data.sources, holdingKeys),
    }
    quoteSourceKeys.value = {
      ...quoteSourceKeys.value,
      ...data.sourceKeys,
    }
    quoteStatuses.value = {
      ...quoteStatuses.value,
      ...Object.fromEntries(symbolKeys.map((key) => [key, data.failed.includes(key) ? 'unavailable' : 'available'])) as Record<string, 'available' | 'unavailable'>,
    }
    quoteUpdatedAt.value = data.fetchedAt
    if (data.failed.length > 0) {
      quoteError.value = '有些標的的行情暫時更新不了，先顯示最後一筆可用價格。'
    }
    await evaluateWatchConditions(data.prices, data.dataDates, data.fetchedAt)
  } catch {
    marketPrices.value = {
      ...pricesForPortfolio(state),
      ...marketPrices.value,
    }
    quoteStatuses.value = {
      ...quoteStatuses.value,
      ...Object.fromEntries(symbolKeys.map((key) => [key, 'unavailable'])) as Record<string, 'available' | 'unavailable'>,
    }
    quoteError.value = '行情暫時更新不了，先顯示最後一筆可用價格。'
  } finally {
    quoteLoading.value = false
  }
}

async function requestExchangeRate(force: boolean): Promise<ExchangeRateData> {
  const data = await $fetch<unknown>('/api/exchange-rate', {
    query: force ? { refresh: '1' } : undefined,
  })
  return parseExchangeRateData(data)
}

async function loadExchangeRate(force = false): Promise<void> {
  if (exchangeRateLoading.value) return

  exchangeRateLoading.value = true
  exchangeRateError.value = ''

  try {
    exchangeRate.value = await requestExchangeRate(force)
    if (!force && !exchangeRateAutoRefreshAttempted.value && exchangeRateStale.value) {
      exchangeRateAutoRefreshAttempted.value = true
      exchangeRate.value = await requestExchangeRate(true)
    }
  } catch {
    exchangeRateError.value = '匯率暫時更新不了，先保留最後一筆可用資料。'
  } finally {
    exchangeRateLoading.value = false
  }
}

async function refreshPortfolioData(): Promise<void> {
  if (dataLoading.value || portfolioRefreshLoading.value) return

  await Promise.all([
    loadExchangeRate(true),
    loadMarketPrices(portfolio.value),
  ])
  await loadTodayConclusion()
}

async function refreshNewsData(): Promise<void> {
  await loadNewsSummary()
  await loadTodayConclusion()
}

async function refreshTodayConclusion(): Promise<void> {
  await loadTodayConclusion()
}

function parseJournalEntry(row: {
  id: string
  entry_date: string
  content: string
  ai_summary?: unknown
  market?: unknown
  symbol?: unknown
  created_at: string
  updated_at: string
}): JournalEntry {
  const target = normalizeStockSelection(row.market, row.symbol)
  return {
    id: row.id,
    entryDate: row.entry_date,
    content: row.content,
    aiSummary: typeof row.ai_summary === 'string' ? row.ai_summary : null,
    market: target?.market ?? null,
    symbol: target?.symbol ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function handleJournalMarketChange(): void {
  if (!journalForm.market) journalForm.symbol = ''
}

async function loadJournalEntries(userId: string): Promise<void> {
  if (!supabase) return

  journalLoading.value = true
  journalError.value = ''

  try {
    const readJournalEntries = (select: string) => supabase
      .from('journal_entries')
      .select(select)
      .eq('user_id', userId)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })

    let { data, error } = await readJournalEntries(journalEntrySelect)
    const targetColumnsMissing = error && (
      error.code === '42703'
      || error.code === 'PGRST204'
      || (/column|schema/i.test(error.message) && /market|symbol/i.test(error.message))
    )
    if (targetColumnsMissing) ({ data, error } = await readJournalEntries(legacyJournalEntrySelect))

    if (error) throw error

    journalEntries.value = (data ?? []).map(parseJournalEntry)
  } catch (error) {
    journalError.value = error instanceof Error ? error.message : '投資筆記目前讀不到'
  } finally {
    journalLoading.value = false
  }
}

async function loadGoals(userId: string): Promise<void> {
  if (!supabase) return

  goalLoading.value = true
  goalError.value = ''
  goals.value = []

  try {
    const { data, error } = await supabase
      .from('goals')
      .select('id, name, target_amount, current_amount, target_date, created_at, updated_at')
      .eq('user_id', userId)
      .order('target_date', { ascending: true })
      .order('created_at', { ascending: true })

    if (error) throw error
    goals.value = (data ?? []).map(parseGoalRow)
  } catch (error) {
    goalError.value = error instanceof Error ? error.message : '生活目標目前讀不到'
  } finally {
    goalLoading.value = false
  }
}

async function loadWatchConditions(userId: string): Promise<void> {
  if (!supabase) return

  watchLoading.value = true
  watchError.value = ''
  watchConditions.value = []

  try {
    const { data, error } = await supabase
      .from('watch_conditions')
      .select(watchConditionSelect)
      .eq('user_id', userId)
      .order('enabled', { ascending: false })
      .order('created_at', { ascending: false })

    if (error) throw error
    watchConditions.value = (data ?? []).map(parseWatchConditionRow)
  } catch (error) {
    watchError.value = error instanceof Error ? error.message : '需要留意的條件目前讀不到'
  } finally {
    watchLoading.value = false
  }
}

async function loadTodayConclusion(): Promise<void> {
  if (!currentUser.value || !portfolioSummary.value) return
  if (todayConclusionLoading.value) return

  const resolvedAiPreferences = resolvePortfolioAiPreferences(aiPreferences.value)
  if (resolvedAiPreferences.length === 'off') {
    todayConclusion.value = { ...disabledTodayConclusion }
    todayConclusionError.value = ''
    return
  }

  if (todayConclusionSourcesStale.value) {
    todayConclusionError.value = todayConclusionFreshnessMessage.value
    return
  }

  todayConclusionLoading.value = true
  todayConclusionError.value = ''

  try {
    const headers = await aiRequestHeaders()
    const data = await $fetch<TodayConclusionApiResponse>('/api/ai/today-conclusion', {
      method: 'POST',
      headers,
      body: {
        summary: {
          ...portfolioSummary.value,
          quoteUpdatedAt: quoteUpdatedAt.value,
          aiPreferences: aiPreferences.value,
          journalEntryIds: aiJournalEntryIdsForToday(),
        },
      },
    })
    todayConclusion.value = {
      conclusion: data.conclusion,
      details: parseTodayConclusionDetails(data.details),
      generatedAt: data.generatedAt,
      format: data.format === 'bullets' ? 'bullets' : 'paragraph',
      usedJournalEntryIds: Array.isArray(data.journalEntryIds)
        ? data.journalEntryIds.filter((id): id is string => typeof id === 'string').slice(0, 8)
        : [],
      source: 'live',
    }
  } catch {
    todayConclusionError.value = 'AI 今日結論目前整理不了，先顯示資料狀態。'
  } finally {
    todayConclusionLoading.value = false
  }
}

async function loadDailyBatchState(userId: string): Promise<void> {
  if (!supabase) return

  dailyDataStatusLoading.value = true
  dailyDataStatusError.value = ''
  const statusDate = todayInTaipei()

  try {
    const [statusResult, conclusionResult] = await Promise.all([
      supabase
        .from('daily_data_status')
        .select('status_date, overall_status, quote_status, snapshot_status, conclusion_status, message, updated_at')
        .eq('user_id', userId)
        .eq('status_date', statusDate)
        .order('status_date', { ascending: false })
        .limit(1),
      supabase
        .from('daily_ai_conclusions')
        .select('conclusion_date, conclusion, details, source, generated_at, summary_format, journal_entry_ids')
        .eq('user_id', userId)
        .eq('conclusion_date', statusDate)
        .order('conclusion_date', { ascending: false })
        .limit(1),
    ])

    if (statusResult.error) throw statusResult.error
    if (conclusionResult.error) throw conclusionResult.error

    const status = statusResult.data?.[0]
    dailyDataStatus.value = status
      ? {
          statusDate: status.status_date,
          overallStatus: ['pending', 'success', 'partial', 'failed'].includes(status.overall_status)
            ? status.overall_status as DailyDataStatus['overallStatus']
            : 'failed',
          quoteStatus: ['pending', 'success', 'partial', 'failed', 'skipped'].includes(status.quote_status)
            ? status.quote_status as DailyDataStatusValue
            : 'failed',
          snapshotStatus: ['pending', 'success', 'partial', 'failed', 'skipped'].includes(status.snapshot_status)
            ? status.snapshot_status as DailyDataStatusValue
            : 'failed',
          conclusionStatus: ['pending', 'success', 'partial', 'failed', 'skipped'].includes(status.conclusion_status)
            ? status.conclusion_status as DailyDataStatusValue
            : 'failed',
          message: typeof status.message === 'string' ? status.message : null,
          updatedAt: status.updated_at,
        }
      : null

    const saved = conclusionResult.data?.[0]
    if (resolvePortfolioAiPreferences(aiPreferences.value).length === 'off') {
      todayConclusion.value = { ...disabledTodayConclusion }
      return
    }
    if (saved && typeof saved.conclusion === 'string' && saved.conclusion.trim() && typeof saved.generated_at === 'string') {
      todayConclusion.value = {
        conclusion: saved.conclusion,
        details: parseTodayConclusionDetails(saved.details),
        generatedAt: saved.generated_at,
        format: saved.summary_format === 'bullets' ? 'bullets' : 'paragraph',
        usedJournalEntryIds: Array.isArray(saved.journal_entry_ids)
          ? saved.journal_entry_ids.filter((id): id is string => typeof id === 'string').slice(0, 8)
          : [],
        conclusionDate: typeof saved.conclusion_date === 'string' ? saved.conclusion_date : undefined,
        source: saved.source === 'daily_batch' ? 'daily_batch' : 'manual',
      }
      if (todayConclusionStale.value) await loadTodayConclusion()
    } else {
      await loadTodayConclusion()
    }
  } catch {
    dailyDataStatus.value = null
    dailyDataStatusError.value = '每日整理的狀態目前讀不到，先使用即時整理。'
    await loadTodayConclusion()
  } finally {
    dailyDataStatusLoading.value = false
  }
}

async function loadNewsSummary(): Promise<void> {
  if (newsLoading.value) return

  newsLoading.value = true
  newsError.value = ''

  try {
    const watchedSymbols = watchConditions.value.map((condition) => ({ market: condition.market, symbol: condition.symbol }))

    // Split from the AI-summary call below: a failed news fetch and a failed AI summary are very
    // different situations (no news at all vs. news is fine but the write-up isn't), and lumping
    // both into one catch produced a single generic message no matter which one actually broke —
    // impossible to tell "NewsAPI 額度用完" from "Gemini 額度用完" from "設定沒填", all of which
    // just showed up as "看不到新聞".
    let feed: {
      articles: Omit<NewsArticle, 'matchedHoldingLabels' | 'relatedCount' | 'relatedSources'>[]
      fetchedAt: string
    }
    try {
      feed = await $fetch('/api/news', {
        query: { q: newsQueryForPortfolio(portfolio.value, watchedSymbols) },
      })
    } catch (error) {
      const statusCode = (error as { statusCode?: number; response?: { status?: number } })?.statusCode
        ?? (error as { response?: { status?: number } })?.response?.status
      newsError.value = newsFetchErrorMessage(statusCode)
      return
    }

    // Raw news list is set before the AI call below, so a failed/slow AI summary never hides it —
    // the AI's "今天的新聞摘要" conclusion is a separate concern from this article list.
    const articles = processNewsArticles(feed.articles, portfolio.value, holdingNames, watchedSymbols)
    newsArticles.value = articles
    newsFetchedAt.value = feed.fetchedAt

    if (articles.length === 0) {
      newsSummary.value = { ...defaultNewsSummary }
      return
    }

    if (aiPreferences.value.accountLength === 'off') {
      newsSummary.value = { ...disabledNewsSummary }
      return
    }

    try {
      const summary = await $fetch<NewsSummary>('/api/ai/news-summary', {
        method: 'POST',
        body: { articles, aiPreferences: aiPreferences.value },
      })
      newsSummary.value = summary
      newsArticles.value = articles.map((article, index) => ({
        ...article,
        translatedTitle: summary.translatedTitles[index] || article.title,
      }))
    } catch {
      newsError.value = 'AI 新聞摘要暫時產生不了，下面的新聞清單仍是最新的。'
    }
  } finally {
    newsLoading.value = false
  }
}

async function loadAssetSnapshots(userId: string): Promise<void> {
  if (!supabase || currentUser.value?.id !== userId) return

  const requestId = ++snapshotRequestId
  const range = snapshotRange.value
  const isCurrent = () => requestId === snapshotRequestId && currentUser.value?.id === userId
  snapshotLoading.value = true
  snapshotError.value = ''

  try {
    const snapshots: AssetSnapshot[] = []
    while (isCurrent()) {
      const { data, error, count } = await supabase
        .from('daily_asset_snapshots')
        .select(assetSnapshotSelect, { count: 'exact' })
        .eq('user_id', userId)
        .gte('snapshot_date', range.start)
        .lte('snapshot_date', range.end)
        .order('snapshot_date', { ascending: false })
        .order('id', { ascending: false })
        .range(snapshots.length, snapshots.length + 499)
      if (!isCurrent()) return
      if (error) throw error
      snapshots.push(...(data ?? []).map(parseAssetSnapshotRow))
      if (!data?.length || (count !== null && snapshots.length >= count)) break
    }
    if (isCurrent()) assetSnapshots.value = snapshots
  } catch (error) {
    if (isCurrent()) snapshotError.value = error instanceof Error ? error.message : '每日資產快照目前讀不到'
  } finally {
    if (isCurrent()) snapshotLoading.value = false
  }
}

async function changeSnapshotRange(range: SnapshotDateRange): Promise<void> {
  snapshotRange.value = snapshotDateRange('custom', range.start, range.end)
  if (currentUser.value) await loadAssetSnapshots(currentUser.value.id)
}

async function captureDailyAssetSnapshot(): Promise<void> {
  if (!supabase || !currentUser.value || isPreviewPortfolio.value || !portfolioId.value) return
  if (quoteError.value) {
    snapshotError.value = '資料尚未更新：行情還沒更新完整，今天先不建立資產快照。'
    return
  }
  const rate = exchangeRate.value
  if (hasForeignCurrency.value && (!rate || !rate.rateDate)) {
    snapshotError.value = '資料尚未更新：匯率還沒取得，今天先不建立資產快照。'
    return
  }

  const summary = calculatePortfolioSummary(portfolio.value, {
    displayCurrency: 'TWD',
    prices: marketPrices.value,
    usdToTwd: rate?.usdToTwd ?? 1,
  })
  const snapshotDate = todayInTaipei()
  const { data: previousRow, error: previousError } = await supabase
    .from('daily_asset_snapshots')
    .select(assetSnapshotSelect)
    .eq('user_id', currentUser.value.id)
    .lt('snapshot_date', snapshotDate)
    .order('snapshot_date', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (previousError) throw previousError

  const previousSnapshot = previousRow ? parseAssetSnapshotRow(previousRow) : null
  const valuation = createAssetSnapshotValuation(
    portfolio.value,
    marketPrices.value,
    hasForeignCurrency.value ? rate?.usdToTwd ?? null : null,
  )
  const staleQuoteLabels = [...quoteStaleKeys.value]
    .map((key) => holdingNames[key] ?? key.split(':')[1] ?? key)
  const details = buildAssetSnapshotDetails(
    valuation,
    previousSnapshot?.details?.valuation ?? null,
    snapshotEventsBetween(transactions.value, cashDividends.value, {
      fromDate: previousSnapshot?.snapshotDate ?? null,
      toDate: snapshotDate,
      baselineDate: initialPortfolioDate.value,
    }),
    {
      dataNotUpdated: [
        ...(previousSnapshot && !previousSnapshot.details ? ['前一筆快照沒有拆解資料'] : []),
        ...(staleQuoteLabels.length > 0 ? [`行情尚未更新：${staleQuoteLabels.join('、')}`] : []),
        ...(exchangeRateStale.value ? ['匯率尚未更新'] : []),
      ],
      previousSnapshotAvailable: Boolean(previousSnapshot),
    },
  )
  const round = (value: number) => Math.round(value * 100) / 100
  const roundRate = (value: number) => Math.round(value * 100_000_000) / 100_000_000
  const { error } = await supabase
    .from('daily_asset_snapshots')
    .upsert({
      user_id: currentUser.value.id,
      snapshot_date: snapshotDate,
      base_currency: 'TWD',
      ...(rate
        ? {
            usd_to_twd: roundRate(rate.usdToTwd),
            exchange_rate_date: rate.rateDate,
            exchange_rate_source: rate.source,
          }
        : {}),
      total_value: round(summary.totalValue),
      total_unrealized_pnl: round(summary.totalUnrealizedPnl),
      stock_value: round(summary.stockValue),
      cash_value: round(summary.cashValue),
      change_breakdown: serializeAssetSnapshotDetails(details),
      source: `${quoteSourceLabel.value}＋投資組合計算`,
    }, { onConflict: 'user_id,snapshot_date' })

  if (error) throw error
}

async function refreshDailyAssetSnapshots(userId: string): Promise<void> {
  try {
    await captureDailyAssetSnapshot()
  } catch (error) {
    snapshotError.value = error instanceof Error ? error.message : '今天的資產快照儲存不了'
  }
  const captureError = snapshotError.value
  await loadAssetSnapshots(userId)
  if (captureError) snapshotError.value = captureError
}

async function loadAccountProfile(): Promise<boolean> {
  if (!currentUser.value) {
    accountProfile.value = null
    return false
  }

  accountLoading.value = true
  try {
    const profile = await accountApi.getAccount()
    accountProfile.value = profile
    if (profile.status !== 'active') {
      resetPreviewState()
      authError.value = '這個帳號目前已停用，資料還在；請聯絡管理者。'
      return false
    }
    return true
  } catch (error) {
    accountProfile.value = null
    authError.value = error instanceof Error ? error.message : '帳號使用狀態目前確認不了'
    return false
  } finally {
    accountLoading.value = false
  }
}

async function handleAuthenticatedSession(userId: string): Promise<void> {
  if (await loadAccountProfile()) {
    await loadCloudLayouts(userId)
    await loadCloudQuoteSourcePreferences(userId)
    await loadCloudAiPreferences(userId)
    await loadCloudThemePreference(userId)
    await loadCloudPortfolio(userId)
  } else {
    loadLocalLayouts(null)
    loadLocalQuoteSourcePreferences(null)
    loadLocalAiPreferences(null)
    resetThemePreferenceToSystem()
  }
}

async function handleDataImported(): Promise<void> {
  if (currentUser.value) await handleAuthenticatedSession(currentUser.value.id)
}

async function loadCurrentBaselineDate(currentPortfolioId: string, version: number): Promise<void> {
  if (!supabase || version < 1) {
    initialPortfolioDate.value = null
    return
  }

  const { data, error } = await supabase
    .from('portfolio_baseline_versions')
    .select('initial_date, created_at')
    .eq('portfolio_id', currentPortfolioId)
    .eq('version', version)
    .maybeSingle()

  if (error) throw error
  initialPortfolioDate.value = typeof data?.initial_date === 'string'
    ? data.initial_date
    : data?.created_at ? dateInTaipei(String(data.created_at)) : null
}

async function loadCloudPortfolio(userId: string): Promise<void> {
  if (!supabase) return

  dataLoading.value = true
  authError.value = ''

  try {
    const { data: cloudPortfolio, error: portfolioError } = await supabase
      .from('portfolios')
      .select('id, state, initial_state, display_currency, ledger_version, initial_version')
      .eq('user_id', userId)
      .maybeSingle()

    if (portfolioError) throw portfolioError

    if (!cloudPortfolio) {
      resetPreviewState()
    } else {
      const loadedPortfolio = parsePortfolioState(cloudPortfolio.state)
      portfolioId.value = cloudPortfolio.id
      isPreviewPortfolio.value = false
      portfolio.value = loadedPortfolio
      ledgerVersion.value = Number(cloudPortfolio.ledger_version ?? 0)
      initialPortfolioVersion.value = Number(cloudPortfolio.initial_version ?? (cloudPortfolio.initial_state ? 1 : 0))
      displayCurrency.value = cloudPortfolio.display_currency === 'USD' ? 'USD' : 'TWD'
      savedDisplayCurrency.value = displayCurrency.value
      initialPortfolio.value = cloudPortfolio.initial_state
        ? parsePortfolioState(cloudPortfolio.initial_state)
        : null
      await loadCurrentBaselineDate(cloudPortfolio.id, initialPortfolioVersion.value)
      marketPrices.value = pricesForPortfolio(loadedPortfolio)

      const { data: cloudTrades, error: tradesError } = await supabase
        .from('trades')
        .select('id, side, market, symbol, quantity, price, fee, tax, currency, occurred_at, created_at, transaction_group_id, version, status, previous_version_id, voided_at, void_reason')
        .eq('portfolio_id', cloudPortfolio.id)
        .order('occurred_at', { ascending: false })
        .order('created_at', { ascending: false })

      if (tradesError) throw tradesError

      transactions.value = sortTransactions((cloudTrades ?? []).map((trade) => mapTransactionRow(trade)))

      const { data: cloudCashDividends, error: cashDividendsError } = await supabase
        .from('cash_dividends')
        .select('id, market, symbol, amount, currency, occurred_at, created_at, transaction_group_id, version, status, previous_version_id, voided_at, void_reason')
        .eq('portfolio_id', cloudPortfolio.id)
        .order('occurred_at', { ascending: false })
        .order('created_at', { ascending: false })

      if (cashDividendsError) throw cashDividendsError

      cashDividends.value = sortCashDividends((cloudCashDividends ?? []).map((dividend) => mapCashDividendRow(dividend)))

      const { data: cloudCorporateEvents, error: corporateEventsError } = await supabase
        .from('corporate_events')
        .select('id, event_type, market, symbol, share_ratio, cash_amount, currency, effective_at, created_at, transaction_group_id, version, status, previous_version_id, voided_at, void_reason')
        .eq('portfolio_id', cloudPortfolio.id)
        .order('effective_at', { ascending: false })
        .order('created_at', { ascending: false })

      if (corporateEventsError) throw corporateEventsError

      corporateEvents.value = sortCorporateEvents((cloudCorporateEvents ?? []).map((event) => mapCorporateEventRow(event)))

    }

    if (!exchangeRate.value) await loadExchangeRate()
    await loadGoals(userId)
    await loadWatchConditions(userId)
    await loadMarketPrices(portfolio.value)
    await refreshDailyAssetSnapshots(userId)
    await loadJournalEntries(userId)
    await loadNewsSummary()
    await loadDailyBatchState(userId)
  } catch (error) {
    authError.value = error instanceof Error ? error.message : '雲端資料目前讀不到'
  } finally {
    dataLoading.value = false
  }
}

function toggleGoalForm(): void {
  if (showGoalForm.value) {
    cancelGoalForm()
    return
  }

  goalError.value = ''
  goalSuccess.value = ''
  editingGoalId.value = null
  showGoalForm.value = true
}

function startGoalEdit(goal: Goal): void {
  goalError.value = ''
  goalSuccess.value = ''
  editingGoalId.value = goal.id
  showGoalForm.value = true
}

function cancelGoalForm(): void {
  showGoalForm.value = false
  editingGoalId.value = null
  goalError.value = ''
}

async function saveGoal(draft: GoalDraft): Promise<void> {
  goalError.value = ''
  goalSuccess.value = ''

  if (!supabase || !currentUser.value) {
    goalError.value = '請先用 Google 登入，才能儲存生活目標。'
    return
  }

  let normalized: GoalDraft
  try {
    normalized = normalizeGoalDraft(draft)
  } catch (error) {
    goalError.value = error instanceof Error ? error.message : '請檢查生活目標的內容。'
    return
  }

  goalSaving.value = true

  try {
    const fields = {
      name: normalized.name,
      target_amount: normalized.targetAmount,
      current_amount: normalized.currentAmount,
      target_date: normalized.targetDate,
    }
    const request = editingGoalId.value
      ? supabase
          .from('goals')
          .update({ ...fields, updated_at: new Date().toISOString() })
          .eq('id', editingGoalId.value)
          .eq('user_id', currentUser.value.id)
      : supabase.from('goals').insert({
          ...fields,
          user_id: currentUser.value.id,
        })
    const { data, error } = await request
      .select('id, name, target_amount, current_amount, target_date, created_at, updated_at')
      .single()

    if (error) throw error

    const savedGoal = parseGoalRow(data)
    const wasEditing = Boolean(editingGoalId.value)
    goals.value = wasEditing
      ? goals.value.map((goal) => goal.id === savedGoal.id ? savedGoal : goal)
      : [...goals.value, savedGoal].sort((a, b) =>
          a.targetDate.localeCompare(b.targetDate) || a.createdAt.localeCompare(b.createdAt),
        )
    cancelGoalForm()
    goalSuccess.value = wasEditing ? '生活目標已更新。' : '生活目標已儲存。'
  } catch (error) {
    goalError.value = error instanceof Error ? error.message : '生活目標目前儲存不了。'
  } finally {
    goalSaving.value = false
  }
}

async function deleteGoal(goal: Goal): Promise<void> {
  if (!supabase || !currentUser.value) {
    goalError.value = '請先用 Google 登入。'
    return
  }
  if (!window.confirm(`要刪除「${goal.name}」嗎？刪除後就不能復原了。`)) return

  goalError.value = ''
  goalSuccess.value = ''
  deletingGoalId.value = goal.id

  try {
    const { error } = await supabase
      .from('goals')
      .delete()
      .eq('id', goal.id)
      .eq('user_id', currentUser.value.id)

    if (error) throw error

    goals.value = goals.value.filter((item) => item.id !== goal.id)
    if (editingGoalId.value === goal.id) cancelGoalForm()
    goalSuccess.value = '生活目標已刪除。'
  } catch (error) {
    goalError.value = error instanceof Error ? error.message : '生活目標目前刪除不了。'
  } finally {
    deletingGoalId.value = null
  }
}

function toggleWatchForm(): void {
  if (showWatchForm.value) {
    cancelWatchForm()
    return
  }

  watchError.value = ''
  watchSuccess.value = ''
  showWatchForm.value = true
}

function cancelWatchForm(): void {
  showWatchForm.value = false
  watchError.value = ''
}

async function saveWatchCondition(draft: WatchConditionDraftInput): Promise<void> {
  watchError.value = ''
  watchSuccess.value = ''

  if (!supabase || !currentUser.value) {
    watchError.value = '請先用 Google 登入，才能儲存需要留意的條件。'
    return
  }

  let normalized: WatchConditionDraft
  try {
    normalized = normalizeWatchConditionDraft(draft)
  } catch (error) {
    watchError.value = error instanceof Error ? error.message : '請檢查需要留意的條件。'
    return
  }

  watchSaving.value = true

  try {
      const { data, error } = await supabase
        .from('watch_conditions')
        .insert(toWatchConditionInsertFields(normalized, currentUser.value.id))
        .select(watchConditionSelect)
        .single()

    if (error) throw error

    const savedCondition = parseWatchConditionRow(data)
    watchConditions.value = [savedCondition, ...watchConditions.value]
    cancelWatchForm()
    watchSuccess.value = '需要留意的條件已儲存。'
    void loadMarketPrices(portfolio.value)
  } catch (error) {
    watchError.value = error instanceof Error ? error.message : '需要留意的條件目前儲存不了。'
  } finally {
    watchSaving.value = false
  }
}

async function markWatchConditionViewed(condition: WatchCondition): Promise<void> {
  if (!supabase || !currentUser.value) {
    watchError.value = '請先用 Google 登入。'
    return
  }
  if (!condition.enabled || condition.evaluationState !== 'attention' || condition.viewedAt) return

  watchError.value = ''
  watchSuccess.value = ''
  updatingWatchConditionId.value = condition.id

  try {
    const { data, error } = await supabase
      .from('watch_conditions')
      .update({
        viewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', condition.id)
      .eq('user_id', currentUser.value.id)
      .select(watchConditionSelect)
      .single()

    if (error) throw error

    const savedCondition = parseWatchConditionRow(data)
    watchConditions.value = watchConditions.value.map((item) =>
      item.id === savedCondition.id ? savedCondition : item,
    )
    watchSuccess.value = '已標記為看過。'
  } catch (error) {
    watchError.value = error instanceof Error ? error.message : '狀態目前更新不了。'
  } finally {
    updatingWatchConditionId.value = null
  }
}

async function toggleWatchConditionEnabled(condition: WatchCondition): Promise<void> {
  if (!supabase || !currentUser.value) {
    watchError.value = '請先用 Google 登入。'
    return
  }

  watchError.value = ''
  watchSuccess.value = ''
  updatingWatchConditionId.value = condition.id

  try {
    const { data, error } = await supabase
      .from('watch_conditions')
      .update({
        enabled: !condition.enabled,
        updated_at: new Date().toISOString(),
      })
      .eq('id', condition.id)
      .eq('user_id', currentUser.value.id)
      .select(watchConditionSelect)
      .single()

    if (error) throw error

    const savedCondition = parseWatchConditionRow(data)
    watchConditions.value = watchConditions.value.map((item) =>
      item.id === savedCondition.id ? savedCondition : item,
    )
    watchSuccess.value = savedCondition.enabled ? '條件已重新開啟。' : '條件已暫停。'
  } catch (error) {
    watchError.value = error instanceof Error ? error.message : '狀態目前更新不了。'
  } finally {
    updatingWatchConditionId.value = null
  }
}

async function saveJournalEntry(): Promise<void> {
  journalError.value = ''
  journalSuccess.value = ''

  if (!supabase || !currentUser.value) {
    journalError.value = '請先用 Google 登入，才能儲存投資筆記。'
    return
  }
  if (!journalForm.entryDate || !journalForm.content.trim()) {
    journalError.value = '請填寫日期和筆記內容。'
    return
  }
  const hasJournalMarket = Boolean(journalForm.market)
  const hasJournalSymbol = Boolean(journalForm.symbol.trim())
  const journalTarget = normalizeStockSelection(journalForm.market, journalForm.symbol)
  if (hasJournalMarket !== hasJournalSymbol || (hasJournalMarket && !journalTarget)) {
    journalError.value = '關聯標的請同時選擇市場與代號，代號限 1–20 碼。'
    return
  }

  journalSaving.value = true

  try {
    const trimmedContent = journalForm.content.trim()
    const editingEntry = editingJournalId.value
      ? journalEntries.value.find((entry) => entry.id === editingJournalId.value)
      : null
    const payload = {
      entry_date: journalForm.entryDate,
      content: trimmedContent,
      market: journalTarget?.market ?? null,
      symbol: journalTarget?.symbol ?? null,
      ...(editingEntry && editingEntry.content !== trimmedContent
        ? { ai_summary: null }
        : {}),
      ...(editingJournalId.value ? { updated_at: new Date().toISOString() } : {}),
    }
    const request = editingJournalId.value
      ? supabase
          .from('journal_entries')
          .update(payload)
          .eq('id', editingJournalId.value)
          .eq('user_id', currentUser.value.id)
      : supabase.from('journal_entries').insert({
          ...payload,
          user_id: currentUser.value.id,
        })
    const { data, error } = await request
      .select(journalEntrySelect)
      .single()

    if (error) throw error

    const savedEntry = parseJournalEntry(data)
    journalEntries.value = editingJournalId.value
      ? journalEntries.value.map((entry) =>
          entry.id === savedEntry.id ? savedEntry : entry,
        )
      : [savedEntry, ...journalEntries.value]
    const wasEditing = Boolean(editingJournalId.value)
    cancelJournalEdit()
    journalSuccess.value = wasEditing ? '這段投資筆記已更新。' : '這段投資筆記已儲存。'
  } catch (error) {
    journalError.value = error instanceof Error ? error.message : '投資筆記目前儲存不了。'
  } finally {
    journalSaving.value = false
  }
}

async function summarizeJournalEntry(entry: JournalEntry): Promise<void> {
  if (!supabase || !currentUser.value) {
    journalError.value = '請先用 Google 登入。'
    return
  }

  journalError.value = ''
  journalSuccess.value = ''
  summarizingJournalId.value = entry.id

  try {
    const headers = await aiRequestHeaders()
    let result: { summary: string }
    try {
      result = await $fetch<{ summary: string }>('/api/ai/journal-summary', {
        method: 'POST',
        headers,
        body: { content: entry.content },
      })
    } catch {
      throw new Error('AI 筆記目前整理不了，請稍後再試。')
    }
    const { data, error } = await supabase
      .from('journal_entries')
      .update({ ai_summary: result.summary })
      .eq('id', entry.id)
      .eq('user_id', currentUser.value.id)
      .eq('content', entry.content)
      .select(journalEntrySelect)
      .maybeSingle()

    if (error) throw error
    if (!data) throw new Error('這篇筆記剛被修改，請重新整理後再產生摘要。')

    const savedEntry = parseJournalEntry(data)
    journalEntries.value = journalEntries.value.map((item) =>
      item.id === savedEntry.id ? savedEntry : item,
    )
    journalSuccess.value = '這篇筆記已整理成一句重點。'
  } catch (error) {
    journalError.value = error instanceof Error ? error.message : 'AI 筆記目前整理不了。'
  } finally {
    summarizingJournalId.value = null
  }
}

function startJournalEdit(entry: JournalEntry): void {
  journalError.value = ''
  journalSuccess.value = ''
  editingJournalId.value = entry.id
  journalForm.entryDate = entry.entryDate
  journalForm.content = entry.content
  journalForm.market = entry.market ?? ''
  journalForm.symbol = entry.symbol ?? ''
}

function cancelJournalEdit(): void {
  editingJournalId.value = null
  journalForm.entryDate = todayInTaipei()
  journalForm.content = ''
  journalForm.market = ''
  journalForm.symbol = ''
}

async function deleteJournalEntry(entry: JournalEntry): Promise<void> {
  if (!supabase || !currentUser.value) {
    journalError.value = '請先用 Google 登入。'
    return
  }
  if (!window.confirm('要刪除這篇投資筆記嗎？刪除後就不能復原了。')) return

  journalError.value = ''
  journalSuccess.value = ''
  deletingJournalId.value = entry.id

  try {
    const { error } = await supabase
      .from('journal_entries')
      .delete()
      .eq('id', entry.id)
      .eq('user_id', currentUser.value.id)

    if (error) throw error

    journalEntries.value = journalEntries.value.filter((item) => item.id !== entry.id)
    if (editingJournalId.value === entry.id) cancelJournalEdit()
    journalSuccess.value = '投資筆記已刪除。'
  } catch (error) {
    journalError.value = error instanceof Error ? error.message : '投資筆記目前刪除不了。'
  } finally {
    deletingJournalId.value = null
  }
}

async function ensureCloudPortfolio(): Promise<string> {
  if (!supabase || !currentUser.value) {
    throw new Error('請先用 Google 登入。')
  }
  if (portfolioId.value) return portfolioId.value
  if (!initialPortfolio.value) {
    throw new Error('請先設定起始資產。')
  }

  const { data, error } = await supabase
    .from('portfolios')
    .insert({
      user_id: currentUser.value.id,
      display_currency: displayCurrency.value,
    })
    .select('id')
    .single()

  if (error) throw error
  portfolioId.value = data.id
  return data.id
}

async function persistTrade(
  trade: Trade,
  occurredAt: string,
): Promise<LedgerMutation> {
  if (!supabase || !currentUser.value) {
    throw new Error('請先用 Google 登入。')
  }

  const currentPortfolioId = await ensureCloudPortfolio()
  const { data, error } = await supabase.rpc('create_trade_version', {
    p_portfolio_id: currentPortfolioId,
    p_side: trade.side,
    p_market: trade.market,
    p_symbol: trade.symbol,
    p_quantity: trade.quantity,
    p_price: trade.price,
    p_fee: trade.fee ?? 0,
    p_tax: trade.tax ?? 0,
    p_currency: trade.currency,
    p_occurred_at: occurredAt,
    p_expected_ledger_version: ledgerVersion.value,
  })

  if (error) throw error
  return parseLedgerMutation(data)
}

async function persistCashDividend(draft: CashDividendDraft): Promise<LedgerMutation> {
  if (!supabase || !currentUser.value) {
    throw new Error('請先用 Google 登入。')
  }

  const currentPortfolioId = await ensureCloudPortfolio()
  const { data, error } = await supabase.rpc('create_cash_dividend_version', {
    p_portfolio_id: currentPortfolioId,
    p_market: draft.market,
    p_symbol: draft.symbol.trim().toUpperCase(),
    p_amount: draft.amount,
    p_currency: draft.market === 'TW' ? 'TWD' : 'USD',
    p_occurred_at: draft.occurredAt,
    p_expected_ledger_version: ledgerVersion.value,
  })

  if (error) throw error
  return parseLedgerMutation(data)
}

async function persistCorporateEvent(draft: CorporateEventDraft): Promise<LedgerMutation> {
  if (!supabase || !currentUser.value) {
    throw new Error('請先用 Google 登入。')
  }

  const currentPortfolioId = await ensureCloudPortfolio()
  const { data, error } = await supabase.rpc('create_corporate_event_version', {
    p_portfolio_id: currentPortfolioId,
    p_event_type: draft.eventType,
    p_market: draft.market,
    p_symbol: draft.symbol.trim().toUpperCase(),
    p_share_ratio: draft.shareRatio,
    p_cash_amount: draft.cashAmount,
    p_currency: draft.market === 'TW' ? 'TWD' : 'USD',
    p_effective_at: draft.effectiveAt,
    p_expected_ledger_version: ledgerVersion.value,
  })

  if (error) throw error
  return parseLedgerMutation(data)
}

async function saveDisplayCurrency(next: Currency): Promise<void> {
  if (next !== 'TWD' && next !== 'USD') return

  const previous = savedDisplayCurrency.value
  displayCurrencyError.value = ''
  if (next === previous) return

  if ((next === 'USD' || hasForeignCurrency.value) && !effectiveUsdToTwd.value) {
    displayCurrency.value = previous
    displayCurrencyError.value = '匯率還沒取得，暫時無法切換顯示幣別。'
    return
  }

  displayCurrency.value = next
  if (!supabase || !currentUser.value || !portfolioId.value) {
    savedDisplayCurrency.value = next
    return
  }

  displayCurrencySaving.value = true
  try {
    const { error } = await supabase
      .from('portfolios')
      .update({ display_currency: next })
      .eq('id', portfolioId.value)
      .eq('user_id', currentUser.value.id)

    if (error) throw error
    savedDisplayCurrency.value = next
    void loadTodayConclusion()
  } catch {
    displayCurrency.value = previous
    displayCurrencyError.value = '顯示幣別儲存不了，請稍後再試。'
  } finally {
    displayCurrencySaving.value = false
  }
}

function toggleTradeForm(): void {
  if (!currentUser.value) {
    tradeError.value = '請先用 Google 登入，才能記交易。'
    return
  }
  if (!initialPortfolio.value) {
    tradeError.value = '請先設定起始資產，才能開始記交易。'
    return
  }
  editingInitialPortfolio.value = false
  showCashDividendForm.value = false
  showCorporateEventForm.value = false
  editingCashDividendId.value = null
  editingCorporateEventId.value = null
  showTradeForm.value = !showTradeForm.value
  editingTransactionId.value = null
  tradeError.value = ''
  tradeSuccess.value = ''
}

function toggleCashDividendForm(): void {
  if (!currentUser.value) {
    cashDividendError.value = '請先用 Google 登入，才能記現金股利。'
    return
  }
  if (!initialPortfolio.value) {
    cashDividendError.value = '請先設定起始資產，才能記現金股利。'
    return
  }
  editingInitialPortfolio.value = false
  showTradeForm.value = false
  showCorporateEventForm.value = false
  editingTransactionId.value = null
  editingCorporateEventId.value = null
  showCashDividendForm.value = !showCashDividendForm.value
  editingCashDividendId.value = null
  cashDividendError.value = ''
  cashDividendSuccess.value = ''
}

function toggleCorporateEventForm(): void {
  if (!currentUser.value) {
    corporateEventError.value = '請先用 Google 登入，才能記企業事件。'
    return
  }
  if (!initialPortfolio.value) {
    corporateEventError.value = '請先設定起始資產，才能記企業事件。'
    return
  }
  editingInitialPortfolio.value = false
  showTradeForm.value = false
  showCashDividendForm.value = false
  editingTransactionId.value = null
  editingCashDividendId.value = null
  showCorporateEventForm.value = !showCorporateEventForm.value
  editingCorporateEventId.value = null
  corporateEventError.value = ''
  corporateEventSuccess.value = ''
}

function startInitialPortfolioEdit(): void {
  if (!initialPortfolio.value) return
  showTradeForm.value = false
  showCashDividendForm.value = false
  showCorporateEventForm.value = false
  editingTransactionId.value = null
  editingCashDividendId.value = null
  editingCorporateEventId.value = null
  editingInitialPortfolio.value = true
  tradeError.value = ''
  tradeSuccess.value = ''
}

function cancelInitialPortfolioEdit(): void {
  editingInitialPortfolio.value = false
  tradeError.value = ''
}

function sortTransactions(records: TransactionRecord[]): TransactionRecord[] {
  return [...records].sort((left, right) =>
    right.occurredAt.localeCompare(left.occurredAt) ||
    right.createdAt.localeCompare(left.createdAt) ||
    right.id.localeCompare(left.id),
  )
}

function sortCashDividends(records: CashDividend[]): CashDividend[] {
  return [...records].sort((left, right) =>
    right.occurredAt.localeCompare(left.occurredAt) ||
    right.createdAt.localeCompare(left.createdAt) ||
    right.id.localeCompare(left.id),
  )
}

function sortCorporateEvents(records: CorporateEvent[]): CorporateEvent[] {
  return [...records].sort((left, right) =>
    right.effectiveAt.localeCompare(left.effectiveAt) ||
    right.createdAt.localeCompare(left.createdAt) ||
    right.id.localeCompare(left.id),
  )
}

function cancelTransactionEdit(): void {
  showTradeForm.value = false
  editingTransactionId.value = null
  tradeError.value = ''
}

function startTransactionEdit(transaction: TransactionRecord): void {
  if (transaction.status === 'voided' || transaction.status === 'superseded') return
  tradeError.value = ''
  tradeSuccess.value = ''
  editingInitialPortfolio.value = false
  showCashDividendForm.value = false
  showCorporateEventForm.value = false
  editingCashDividendId.value = null
  editingCorporateEventId.value = null
  editingTransactionId.value = transaction.id
  showTradeForm.value = true
}

function cancelCashDividendEdit(): void {
  showCashDividendForm.value = false
  editingCashDividendId.value = null
  cashDividendError.value = ''
}

function startCashDividendEdit(dividend: CashDividend): void {
  if (dividend.status === 'voided' || dividend.status === 'superseded') return
  cashDividendError.value = ''
  cashDividendSuccess.value = ''
  editingInitialPortfolio.value = false
  showTradeForm.value = false
  showCorporateEventForm.value = false
  editingTransactionId.value = null
  editingCorporateEventId.value = null
  editingCashDividendId.value = dividend.id
  showCashDividendForm.value = true
}

function cancelCorporateEventEdit(): void {
  showCorporateEventForm.value = false
  editingCorporateEventId.value = null
  corporateEventError.value = ''
}

function startCorporateEventEdit(event: CorporateEvent): void {
  if (event.status === 'voided' || event.status === 'superseded') return
  corporateEventError.value = ''
  corporateEventSuccess.value = ''
  editingInitialPortfolio.value = false
  showTradeForm.value = false
  showCashDividendForm.value = false
  editingTransactionId.value = null
  editingCashDividendId.value = null
  editingCorporateEventId.value = event.id
  showCorporateEventForm.value = true
}

function applyLedgerMutation(mutation: LedgerMutation): void {
  portfolio.value = mutation.state
  ledgerVersion.value = mutation.ledgerVersion
  initialPortfolioVersion.value = mutation.initialVersion
}

async function saveInitialPortfolio(state: PortfolioState, initialDate: string): Promise<void> {
  tradeError.value = ''
  tradeSuccess.value = ''

  if (!supabase || !currentUser.value) {
    tradeError.value = '請先用 Google 登入，才能設定起始資產。'
    return
  }

  settingInitialPortfolio.value = true
  try {
    const parsedInitialPortfolio = parsePortfolioState(state)
    const parsedInitialDate = validateInitialDate(initialDate)
    replayTrades(parsedInitialPortfolio, transactions.value, cashDividends.value, parsedInitialDate, corporateEvents.value)

    if (!portfolioId.value) {
      const { data, error } = await supabase
        .from('portfolios')
        .insert({
          user_id: currentUser.value.id,
          display_currency: displayCurrency.value,
        })
        .select('id')
        .single()
      if (error) throw error
      portfolioId.value = data.id
    }

    const currentPortfolioId = portfolioId.value
    if (!currentPortfolioId) throw new Error('投資組合建立不了。')

    const { data, error } = await supabase.rpc('set_portfolio_baseline', {
      p_portfolio_id: currentPortfolioId,
      p_initial_state: parsedInitialPortfolio,
      p_initial_date: parsedInitialDate,
      p_expected_ledger_version: ledgerVersion.value,
    })
    if (error) throw error
    const mutation = parseLedgerMutation(data)

    initialPortfolio.value = parsedInitialPortfolio
    initialPortfolioDate.value = parsedInitialDate
    applyLedgerMutation(mutation)
    await loadCurrentBaselineDate(currentPortfolioId, mutation.initialVersion)
    isPreviewPortfolio.value = false
    editingInitialPortfolio.value = false
    showTradeForm.value = false
    showCashDividendForm.value = false
    showCorporateEventForm.value = false
    editingCashDividendId.value = null
    editingCorporateEventId.value = null
    await loadMarketPrices(mutation.state)
    await refreshDailyAssetSnapshots(currentUser.value.id)
    tradeSuccess.value = initialPortfolioVersion.value > 1
      ? '起算資產已修正，投資組合重新算好了。'
      : '起始資產已設定，可以開始記交易了。'
  } catch (error) {
    tradeError.value = error instanceof Error ? error.message : '起始資產儲存不了，請檢查資料。'
  } finally {
    settingInitialPortfolio.value = false
  }
}

async function submitTrade(draft: TradeDraft): Promise<void> {
  tradeError.value = ''
  tradeSuccess.value = ''

  if (authLoading.value || dataLoading.value) {
    tradeError.value = '正在確認登入和資料狀態，請等一下再試。'
    return
  }
  if (!supabase || !currentUser.value) {
    tradeError.value = '請先用 Google 登入，才能儲存交易紀錄。'
    return
  }

  savingTrade.value = true

  try {
    if (!initialPortfolio.value) throw new Error('請先設定起始資產。')
    assertTradeAtOrAfterBaseline(draft.occurredAt, initialPortfolioDate.value)
    const trade = tradeFromDraft(draft)
    replayTrades(initialPortfolio.value, [
      ...transactions.value,
      {
        ...trade,
        id: 'pending-trade',
        occurredAt: draft.occurredAt,
        createdAt: new Date().toISOString(),
        status: 'active',
      },
    ], cashDividends.value, initialPortfolioDate.value, corporateEvents.value)
    const priceKey = holdingKey(trade.market, trade.symbol)
    const mutation = await persistTrade(trade, draft.occurredAt)
    if (!mutation.trade) throw new Error('雲端資料沒有回傳交易紀錄。')

    marketPrices.value = {
      ...marketPrices.value,
      [priceKey]: trade.price,
    }
    isPreviewPortfolio.value = false
    applyLedgerMutation(mutation)
    transactions.value = sortTransactions([...transactions.value, mutation.trade])
    void (async () => {
      await loadMarketPrices(mutation.state)
      if (currentUser.value) await refreshDailyAssetSnapshots(currentUser.value.id)
      await loadTodayConclusion()
      await loadNewsSummary()
    })()
    tradeSuccess.value = `${trade.side === 'buy' ? '買入' : '賣出'} ${trade.symbol} 已記下。`
    showTradeForm.value = false
  } catch (error) {
    tradeError.value = error instanceof Error ? error.message : '交易儲存不了，請檢查輸入內容。'
  } finally {
    savingTrade.value = false
  }
}

async function updateTransaction(draft: TradeDraft): Promise<void> {
  if (!supabase || !currentUser.value || !portfolioId.value || !initialPortfolio.value || !editingTransaction.value) {
    tradeError.value = '請先用 Google 登入並設定起始資產。'
    return
  }

  tradeError.value = ''
  tradeSuccess.value = ''
  savingTrade.value = true

  try {
    const trade = tradeFromDraft(draft)
    assertTradeAtOrAfterBaseline(draft.occurredAt, initialPortfolioDate.value)
    const previousTrade = editingTransaction.value
    if (!previousTrade) throw new Error('找不到要編輯的有效交易。')
    const nextTransactions = transactions.value.map((transaction) =>
      transaction.id === editingTransaction.value?.id
        ? { ...transaction, status: 'superseded' as const }
        : transaction,
    )
    replayTrades(initialPortfolio.value, [
      ...nextTransactions,
      {
        ...trade,
        id: 'pending-edit',
        occurredAt: draft.occurredAt,
        createdAt: new Date().toISOString(),
        transactionGroupId: previousTrade.transactionGroupId,
        version: (previousTrade.version ?? 1) + 1,
        status: 'active',
      },
    ], cashDividends.value, initialPortfolioDate.value, corporateEvents.value)
    const { data, error } = await supabase.rpc('edit_trade_version', {
      p_portfolio_id: portfolioId.value,
      p_trade_id: previousTrade.id,
      p_side: trade.side,
      p_market: trade.market,
      p_symbol: trade.symbol,
      p_quantity: trade.quantity,
      p_price: trade.price,
      p_fee: trade.fee ?? 0,
      p_tax: trade.tax ?? 0,
      p_currency: trade.currency,
      p_occurred_at: draft.occurredAt,
      p_expected_ledger_version: ledgerVersion.value,
    })
    if (error) throw error
    const mutation = parseLedgerMutation(data)
    if (!mutation.trade) throw new Error('雲端資料沒有回傳更新後的交易紀錄。')

    applyLedgerMutation(mutation)
    transactions.value = sortTransactions([
      ...transactions.value.map((transaction) => transaction.id === (mutation.previousTradeId ?? previousTrade.id)
        ? { ...transaction, status: 'superseded' as const }
        : transaction),
      mutation.trade,
    ])
    marketPrices.value = { ...marketPrices.value, [holdingKey(trade.market, trade.symbol)]: trade.price }
    cancelTransactionEdit()
    tradeSuccess.value = '交易紀錄已更新，投資組合重新算好了。'
    void loadMarketPrices(mutation.state)
  } catch (error) {
    tradeError.value = error instanceof Error ? error.message : '交易紀錄目前更新不了。'
  } finally {
    savingTrade.value = false
  }
}

async function voidTransaction(transaction: TransactionRecord): Promise<void> {
  if (!supabase || !currentUser.value || !portfolioId.value || !initialPortfolio.value) {
    tradeError.value = '請先用 Google 登入並設定起始資產。'
    return
  }
  if (transaction.status === 'voided' || transaction.status === 'superseded') return
  if (!window.confirm(`要把 ${transaction.symbol} 的這筆交易作廢嗎？資料會保留，之後也能恢復。`)) return

  tradeError.value = ''
  tradeSuccess.value = ''
  processingTransactionId.value = transaction.id

  try {
    const nextTransactions = transactions.value.map((item) => item.id === transaction.id
      ? { ...item, status: 'voided' as const, voidedAt: new Date().toISOString() }
      : item)
    replayTrades(initialPortfolio.value, nextTransactions, cashDividends.value, initialPortfolioDate.value, corporateEvents.value)
    const { data, error } = await supabase.rpc('void_trade_version', {
      p_portfolio_id: portfolioId.value,
      p_trade_id: transaction.id,
      p_expected_ledger_version: ledgerVersion.value,
    })
    if (error) throw error
    const mutation = parseLedgerMutation(data)
    if (!mutation.trade) throw new Error('雲端資料沒有回傳作廢後的交易紀錄。')

    applyLedgerMutation(mutation)
    transactions.value = transactions.value.map((item) => item.id === transaction.id ? mutation.trade! : item)
    if (editingTransactionId.value === transaction.id) cancelTransactionEdit()
    tradeSuccess.value = '交易已作廢，投資組合重新算好了。'
    void loadMarketPrices(mutation.state)
  } catch (error) {
    tradeError.value = error instanceof Error ? error.message : '交易目前作廢不了。'
  } finally {
    processingTransactionId.value = null
  }
}

async function restoreTransaction(transaction: TransactionRecord): Promise<void> {
  if (!supabase || !currentUser.value || !portfolioId.value || !initialPortfolio.value) {
    tradeError.value = '請先用 Google 登入並設定起始資產。'
    return
  }
  if (transaction.status !== 'voided') return

  tradeError.value = ''
  tradeSuccess.value = ''
  processingTransactionId.value = transaction.id

  try {
    const restoredTransaction: TransactionRecord = {
      ...transaction,
      id: 'pending-restore',
      createdAt: new Date().toISOString(),
      status: 'active',
      version: (transaction.version ?? 1) + 1,
      previousVersionId: transaction.id,
      voidedAt: null,
      voidReason: null,
    }
    assertTradeAtOrAfterBaseline(restoredTransaction.occurredAt, initialPortfolioDate.value)
    replayTrades(initialPortfolio.value, [...transactions.value, restoredTransaction], cashDividends.value, initialPortfolioDate.value, corporateEvents.value)
    const { data, error } = await supabase.rpc('restore_trade_version', {
      p_portfolio_id: portfolioId.value,
      p_trade_id: transaction.id,
      p_expected_ledger_version: ledgerVersion.value,
    })
    if (error) throw error
    const mutation = parseLedgerMutation(data)
    if (!mutation.trade) throw new Error('雲端資料沒有回傳恢復後的交易紀錄。')

    applyLedgerMutation(mutation)
    transactions.value = sortTransactions([
      ...transactions.value.map((item) => item.id === (mutation.previousTradeId ?? transaction.id)
        ? { ...item, status: 'superseded' as const }
        : item),
      mutation.trade,
    ])
    tradeSuccess.value = '交易已恢復為有效版本，投資組合重新算好了。'
    void loadMarketPrices(mutation.state)
  } catch (error) {
    tradeError.value = error instanceof Error ? error.message : '交易目前恢復不了。'
  } finally {
    processingTransactionId.value = null
  }
}

async function submitCashDividend(draft: CashDividendDraft): Promise<void> {
  cashDividendError.value = ''
  cashDividendSuccess.value = ''

  if (authLoading.value || dataLoading.value) {
    cashDividendError.value = '正在確認登入和資料狀態，請等一下再試。'
    return
  }
  if (!supabase || !currentUser.value) {
    cashDividendError.value = '請先用 Google 登入，才能儲存現金股利。'
    return
  }

  savingCashDividend.value = true

  try {
    if (!initialPortfolio.value) throw new Error('請先設定起始資產。')
    assertTradeAtOrAfterBaseline(draft.occurredAt, initialPortfolioDate.value)
    const dividend: CashDividend = {
      id: 'pending-cash-dividend',
      market: draft.market,
      symbol: draft.symbol.trim().toUpperCase(),
      amount: draft.amount,
      currency: draft.market === 'TW' ? 'TWD' : 'USD',
      occurredAt: draft.occurredAt,
      createdAt: new Date().toISOString(),
      status: 'active',
    }
    replayTrades(initialPortfolio.value, transactions.value, [...cashDividends.value, dividend], initialPortfolioDate.value, corporateEvents.value)
    const mutation = await persistCashDividend(draft)
    if (!mutation.cashDividend) throw new Error('雲端資料沒有回傳現金股利紀錄。')

    isPreviewPortfolio.value = false
    applyLedgerMutation(mutation)
    cashDividends.value = sortCashDividends([...cashDividends.value, mutation.cashDividend])
    void (async () => {
      await loadMarketPrices(mutation.state)
      if (currentUser.value) await refreshDailyAssetSnapshots(currentUser.value.id)
      await loadTodayConclusion()
    })()
    cashDividendSuccess.value = `${mutation.cashDividend.symbol} 的現金股利已記下。`
    showCashDividendForm.value = false
  } catch (error) {
    cashDividendError.value = error instanceof Error ? error.message : '現金股利儲存不了，請檢查輸入內容。'
  } finally {
    savingCashDividend.value = false
  }
}

async function updateCashDividend(draft: CashDividendDraft): Promise<void> {
  if (!supabase || !currentUser.value || !portfolioId.value || !initialPortfolio.value || !editingCashDividend.value) {
    cashDividendError.value = '請先用 Google 登入並設定起始資產。'
    return
  }

  cashDividendError.value = ''
  cashDividendSuccess.value = ''
  savingCashDividend.value = true

  try {
    const previousDividend = editingCashDividend.value
    assertTradeAtOrAfterBaseline(draft.occurredAt, initialPortfolioDate.value)
    const nextDividends = cashDividends.value.map((dividend) =>
      dividend.id === previousDividend.id
        ? { ...dividend, status: 'superseded' as const }
        : dividend,
    )
    const pendingDividend: CashDividend = {
      id: 'pending-cash-dividend-edit',
      market: draft.market,
      symbol: draft.symbol.trim().toUpperCase(),
      amount: draft.amount,
      currency: draft.market === 'TW' ? 'TWD' : 'USD',
      occurredAt: draft.occurredAt,
      createdAt: new Date().toISOString(),
      transactionGroupId: previousDividend.transactionGroupId,
      version: (previousDividend.version ?? 1) + 1,
      status: 'active',
    }
    replayTrades(initialPortfolio.value, transactions.value, [...nextDividends, pendingDividend], initialPortfolioDate.value, corporateEvents.value)
    const { data, error } = await supabase.rpc('edit_cash_dividend_version', {
      p_portfolio_id: portfolioId.value,
      p_cash_dividend_id: previousDividend.id,
      p_market: draft.market,
      p_symbol: draft.symbol.trim().toUpperCase(),
      p_amount: draft.amount,
      p_currency: draft.market === 'TW' ? 'TWD' : 'USD',
      p_occurred_at: draft.occurredAt,
      p_expected_ledger_version: ledgerVersion.value,
    })
    if (error) throw error
    const mutation = parseLedgerMutation(data)
    if (!mutation.cashDividend) throw new Error('雲端資料沒有回傳更新後的現金股利紀錄。')

    applyLedgerMutation(mutation)
    cashDividends.value = sortCashDividends([
      ...cashDividends.value.map((dividend) => dividend.id === (mutation.previousCashDividendId ?? previousDividend.id)
        ? { ...dividend, status: 'superseded' as const }
        : dividend),
      mutation.cashDividend,
    ])
    cancelCashDividendEdit()
    cashDividendSuccess.value = '現金股利已更新，投資組合重新算好了。'
    void loadMarketPrices(mutation.state)
  } catch (error) {
    cashDividendError.value = error instanceof Error ? error.message : '現金股利目前更新不了。'
  } finally {
    savingCashDividend.value = false
  }
}

async function voidCashDividend(dividend: CashDividend): Promise<void> {
  if (!supabase || !currentUser.value || !portfolioId.value || !initialPortfolio.value) {
    cashDividendError.value = '請先用 Google 登入並設定起始資產。'
    return
  }
  if (dividend.status === 'voided' || dividend.status === 'superseded') return
  if (!window.confirm(`要把 ${dividend.symbol} 的這筆現金股利作廢嗎？資料會保留，之後也能恢復。`)) return

  cashDividendError.value = ''
  cashDividendSuccess.value = ''
  processingCashDividendId.value = dividend.id

  try {
    const nextDividends = cashDividends.value.map((item) => item.id === dividend.id
      ? { ...item, status: 'voided' as const, voidedAt: new Date().toISOString() }
      : item)
    replayTrades(initialPortfolio.value, transactions.value, nextDividends, initialPortfolioDate.value, corporateEvents.value)
    const { data, error } = await supabase.rpc('void_cash_dividend_version', {
      p_portfolio_id: portfolioId.value,
      p_cash_dividend_id: dividend.id,
      p_expected_ledger_version: ledgerVersion.value,
    })
    if (error) throw error
    const mutation = parseLedgerMutation(data)
    if (!mutation.cashDividend) throw new Error('雲端資料沒有回傳作廢後的現金股利紀錄。')

    applyLedgerMutation(mutation)
    cashDividends.value = cashDividends.value.map((item) => item.id === dividend.id ? mutation.cashDividend! : item)
    if (editingCashDividendId.value === dividend.id) cancelCashDividendEdit()
    cashDividendSuccess.value = '現金股利已作廢，投資組合重新算好了。'
    void loadMarketPrices(mutation.state)
  } catch (error) {
    cashDividendError.value = error instanceof Error ? error.message : '現金股利目前作廢不了。'
  } finally {
    processingCashDividendId.value = null
  }
}

async function restoreCashDividend(dividend: CashDividend): Promise<void> {
  if (!supabase || !currentUser.value || !portfolioId.value || !initialPortfolio.value) {
    cashDividendError.value = '請先用 Google 登入並設定起始資產。'
    return
  }
  if (dividend.status !== 'voided') return

  cashDividendError.value = ''
  cashDividendSuccess.value = ''
  processingCashDividendId.value = dividend.id

  try {
    const restoredDividend: CashDividend = {
      ...dividend,
      id: 'pending-cash-dividend-restore',
      createdAt: new Date().toISOString(),
      status: 'active',
      version: (dividend.version ?? 1) + 1,
      previousVersionId: dividend.id,
      voidedAt: null,
      voidReason: null,
    }
    assertTradeAtOrAfterBaseline(restoredDividend.occurredAt, initialPortfolioDate.value)
    replayTrades(initialPortfolio.value, transactions.value, [...cashDividends.value, restoredDividend], initialPortfolioDate.value, corporateEvents.value)
    const { data, error } = await supabase.rpc('restore_cash_dividend_version', {
      p_portfolio_id: portfolioId.value,
      p_cash_dividend_id: dividend.id,
      p_expected_ledger_version: ledgerVersion.value,
    })
    if (error) throw error
    const mutation = parseLedgerMutation(data)
    if (!mutation.cashDividend) throw new Error('雲端資料沒有回傳恢復後的現金股利紀錄。')

    applyLedgerMutation(mutation)
    cashDividends.value = sortCashDividends([
      ...cashDividends.value.map((item) => item.id === (mutation.previousCashDividendId ?? dividend.id)
        ? { ...item, status: 'superseded' as const }
        : item),
      mutation.cashDividend,
    ])
    cashDividendSuccess.value = '現金股利已恢復為有效版本，投資組合重新算好了。'
    void loadMarketPrices(mutation.state)
  } catch (error) {
    cashDividendError.value = error instanceof Error ? error.message : '現金股利目前恢復不了。'
  } finally {
    processingCashDividendId.value = null
  }
}

async function submitCorporateEvent(draft: CorporateEventDraft): Promise<void> {
  corporateEventError.value = ''
  corporateEventSuccess.value = ''

  if (authLoading.value || dataLoading.value) {
    corporateEventError.value = '正在確認登入和資料狀態，請等一下再試。'
    return
  }
  if (!supabase || !currentUser.value) {
    corporateEventError.value = '請先用 Google 登入，才能儲存企業事件。'
    return
  }

  savingCorporateEvent.value = true
  try {
    if (!initialPortfolio.value) throw new Error('請先設定起始資產。')
    assertCorporateEventAtOrAfterBaseline(draft.effectiveAt, initialPortfolioDate.value)
    const event: CorporateEvent = {
      id: 'pending-corporate-event',
      eventType: draft.eventType,
      market: draft.market,
      symbol: draft.symbol.trim().toUpperCase(),
      shareRatio: draft.shareRatio,
      cashAmount: draft.cashAmount,
      currency: draft.market === 'TW' ? 'TWD' : 'USD',
      effectiveAt: draft.effectiveAt,
      createdAt: new Date().toISOString(),
      status: 'active',
    }
    replayTrades(initialPortfolio.value, transactions.value, cashDividends.value, initialPortfolioDate.value, [...corporateEvents.value, event])
    const mutation = await persistCorporateEvent(draft)
    if (!mutation.corporateEvent) throw new Error('雲端資料沒有回傳企業事件紀錄。')

    isPreviewPortfolio.value = false
    applyLedgerMutation(mutation)
    corporateEvents.value = sortCorporateEvents([...corporateEvents.value, mutation.corporateEvent])
    void (async () => {
      await loadMarketPrices(mutation.state)
      if (currentUser.value) await refreshDailyAssetSnapshots(currentUser.value.id)
      await loadTodayConclusion()
    })()
    corporateEventSuccess.value = `${mutation.corporateEvent.symbol} 的${corporateEventLabel(mutation.corporateEvent.eventType)}已記下。`
    showCorporateEventForm.value = false
  } catch (error) {
    corporateEventError.value = error instanceof Error ? error.message : '企業事件儲存不了，請檢查輸入內容。'
  } finally {
    savingCorporateEvent.value = false
  }
}

async function updateCorporateEvent(draft: CorporateEventDraft): Promise<void> {
  if (!supabase || !currentUser.value || !portfolioId.value || !initialPortfolio.value || !editingCorporateEvent.value) {
    corporateEventError.value = '請先用 Google 登入並設定起始資產。'
    return
  }

  corporateEventError.value = ''
  corporateEventSuccess.value = ''
  savingCorporateEvent.value = true
  try {
    const previousEvent = editingCorporateEvent.value
    assertCorporateEventAtOrAfterBaseline(draft.effectiveAt, initialPortfolioDate.value)
    const nextEvents = corporateEvents.value.map((event) => event.id === previousEvent.id
      ? { ...event, status: 'superseded' as const }
      : event)
    const pendingEvent: CorporateEvent = {
      id: 'pending-corporate-event-edit',
      eventType: draft.eventType,
      market: draft.market,
      symbol: draft.symbol.trim().toUpperCase(),
      shareRatio: draft.shareRatio,
      cashAmount: draft.cashAmount,
      currency: draft.market === 'TW' ? 'TWD' : 'USD',
      effectiveAt: draft.effectiveAt,
      createdAt: new Date().toISOString(),
      transactionGroupId: previousEvent.transactionGroupId,
      version: (previousEvent.version ?? 1) + 1,
      status: 'active',
    }
    replayTrades(initialPortfolio.value, transactions.value, cashDividends.value, initialPortfolioDate.value, [...nextEvents, pendingEvent])
    const { data, error } = await supabase.rpc('edit_corporate_event_version', {
      p_portfolio_id: portfolioId.value,
      p_corporate_event_id: previousEvent.id,
      p_event_type: draft.eventType,
      p_market: draft.market,
      p_symbol: draft.symbol.trim().toUpperCase(),
      p_share_ratio: draft.shareRatio,
      p_cash_amount: draft.cashAmount,
      p_currency: draft.market === 'TW' ? 'TWD' : 'USD',
      p_effective_at: draft.effectiveAt,
      p_expected_ledger_version: ledgerVersion.value,
    })
    if (error) throw error
    const mutation = parseLedgerMutation(data)
    if (!mutation.corporateEvent) throw new Error('雲端資料沒有回傳更新後的企業事件紀錄。')

    applyLedgerMutation(mutation)
    corporateEvents.value = sortCorporateEvents([
      ...corporateEvents.value.map((event) => event.id === (mutation.previousCorporateEventId ?? previousEvent.id)
        ? { ...event, status: 'superseded' as const }
        : event),
      mutation.corporateEvent,
    ])
    cancelCorporateEventEdit()
    corporateEventSuccess.value = '企業事件已更新，投資組合重新算好了。'
    void loadMarketPrices(mutation.state)
  } catch (error) {
    corporateEventError.value = error instanceof Error ? error.message : '企業事件目前更新不了。'
  } finally {
    savingCorporateEvent.value = false
  }
}

async function voidCorporateEvent(event: CorporateEvent): Promise<void> {
  if (!supabase || !currentUser.value || !portfolioId.value || !initialPortfolio.value) {
    corporateEventError.value = '請先用 Google 登入並設定起始資產。'
    return
  }
  if (event.status === 'voided' || event.status === 'superseded') return
  if (!window.confirm(`要把 ${event.symbol} 的這筆企業事件作廢嗎？資料會保留，之後也能恢復。`)) return

  corporateEventError.value = ''
  corporateEventSuccess.value = ''
  processingCorporateEventId.value = event.id
  try {
    const nextEvents = corporateEvents.value.map((item) => item.id === event.id
      ? { ...item, status: 'voided' as const, voidedAt: new Date().toISOString() }
      : item)
    replayTrades(initialPortfolio.value, transactions.value, cashDividends.value, initialPortfolioDate.value, nextEvents)
    const { data, error } = await supabase.rpc('void_corporate_event_version', {
      p_portfolio_id: portfolioId.value,
      p_corporate_event_id: event.id,
      p_expected_ledger_version: ledgerVersion.value,
    })
    if (error) throw error
    const mutation = parseLedgerMutation(data)
    if (!mutation.corporateEvent) throw new Error('雲端資料沒有回傳作廢後的企業事件紀錄。')

    applyLedgerMutation(mutation)
    corporateEvents.value = corporateEvents.value.map((item) => item.id === event.id ? mutation.corporateEvent! : item)
    if (editingCorporateEventId.value === event.id) cancelCorporateEventEdit()
    corporateEventSuccess.value = '企業事件已作廢，投資組合重新算好了。'
    void loadMarketPrices(mutation.state)
  } catch (error) {
    corporateEventError.value = error instanceof Error ? error.message : '企業事件目前作廢不了。'
  } finally {
    processingCorporateEventId.value = null
  }
}

async function restoreCorporateEvent(event: CorporateEvent): Promise<void> {
  if (!supabase || !currentUser.value || !portfolioId.value || !initialPortfolio.value) {
    corporateEventError.value = '請先用 Google 登入並設定起始資產。'
    return
  }
  if (event.status !== 'voided') return

  corporateEventError.value = ''
  corporateEventSuccess.value = ''
  processingCorporateEventId.value = event.id
  try {
    const restoredEvent: CorporateEvent = {
      ...event,
      id: 'pending-corporate-event-restore',
      createdAt: new Date().toISOString(),
      status: 'active',
      version: (event.version ?? 1) + 1,
      previousVersionId: event.id,
      voidedAt: null,
      voidReason: null,
    }
    assertCorporateEventAtOrAfterBaseline(restoredEvent.effectiveAt, initialPortfolioDate.value)
    replayTrades(initialPortfolio.value, transactions.value, cashDividends.value, initialPortfolioDate.value, [...corporateEvents.value, restoredEvent])
    const { data, error } = await supabase.rpc('restore_corporate_event_version', {
      p_portfolio_id: portfolioId.value,
      p_corporate_event_id: event.id,
      p_expected_ledger_version: ledgerVersion.value,
    })
    if (error) throw error
    const mutation = parseLedgerMutation(data)
    if (!mutation.corporateEvent) throw new Error('雲端資料沒有回傳恢復後的企業事件紀錄。')

    applyLedgerMutation(mutation)
    corporateEvents.value = sortCorporateEvents([
      ...corporateEvents.value.map((item) => item.id === (mutation.previousCorporateEventId ?? event.id)
        ? { ...item, status: 'superseded' as const }
        : item),
      mutation.corporateEvent,
    ])
    corporateEventSuccess.value = '企業事件已恢復為有效版本，投資組合重新算好了。'
    void loadMarketPrices(mutation.state)
  } catch (error) {
    corporateEventError.value = error instanceof Error ? error.message : '企業事件目前恢復不了。'
  } finally {
    processingCorporateEventId.value = null
  }
}

function corporateEventLabel(eventType: CorporateEvent['eventType']): string {
  return eventType === 'stock_dividend' ? '股票股利'
    : eventType === 'split' ? '拆股'
      : eventType === 'reverse_split' ? '合併'
        : '除權息'
}

async function signInWithGoogle(): Promise<void> {
  if (!supabase) {
    authError.value = '系統設定還沒完成，暫時無法登入。'
    return
  }

  authLoading.value = true
  authError.value = ''
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  })

  if (error) {
    authError.value = error.message
    authLoading.value = false
  }
}

async function signOut(): Promise<void> {
  if (!supabase) return

  const { error } = await supabase.auth.signOut()
  if (error) authError.value = error.message
}

let authSubscription: { unsubscribe: () => void } | null = null

// 等登入狀態確認完（不論結果是示範資料還是真的登入）再自動開始導覽，避免導覽開始
// 沒多久，畫面又因為登入完成重新排版，讓提示框跟目標對不上。
watch(authLoading, (loading) => {
  if (loading || hasSeenOnboardingTour()) return
  startOnboardingTour()
})

onMounted(async () => {
  seedInitialThemePreference()
  if (typeof window !== 'undefined' && window.matchMedia) {
    themeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    themeMediaQuery.addEventListener('change', handleSystemThemeChange)
  }
  journalForm.entryDate = todayInTaipei()
  loadLocalLayouts(null)
  loadLocalQuoteSourcePreferences(null)
  loadLocalAiPreferences(null)
  await nextTick()
  void setupScrollTrigger()
  await loadExchangeRate()

  if (!supabase) {
    authError.value = '系統設定還沒完成，暫時無法登入。'
    authLoading.value = false
    return
  }

  const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
    currentUser.value = session?.user ?? null
    if (event === 'SIGNED_OUT') {
      accountProfile.value = null
      resetPreviewState()
      loadLocalLayouts(null)
      loadLocalQuoteSourcePreferences(null)
      loadLocalAiPreferences(null)
      resetThemePreferenceToSystem()
      void loadExchangeRate()
      void loadNewsSummary()
      if (route.path !== '/') void navigateTo('/')
      return
    }
    if (event === 'SIGNED_IN' && session) {
      window.setTimeout(() => void handleAuthenticatedSession(session.user.id), 0)
    }
  })
  authSubscription = authListener.subscription

  try {
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error

    currentUser.value = data.session?.user ?? null
    if (data.session) await handleAuthenticatedSession(data.session.user.id)
    else await loadNewsSummary()
  } catch (error) {
    authError.value = error instanceof Error ? error.message : 'Google 登入狀態目前確認不了'
  } finally {
    authLoading.value = false
  }
})

onUnmounted(() => {
  authSubscription?.unsubscribe()
  scrollTriggerCleanup?.()
  scrollTriggerRefresh = null
  resetDashboardPointer()
  themeMediaQuery?.removeEventListener('change', handleSystemThemeChange)
})
</script>

<template>
<div class="shell">
    <header class="site-header">
      <div class="header-inner">
        <NuxtLink class="brand" to="/">
          <span class="brand-mark" aria-hidden="true">
            <svg class="brand-mark-icon" viewBox="0 0 24 24" fill="none">
              <path d="M12 18.5v-7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
              <path d="M12 13c0-3.1-2.3-5.3-5.7-5.4-.1 3.3 2.4 5.6 5.7 5.7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M12 11.3c0-2.6 1.9-4.5 4.7-4.7.1 2.7-1.9 4.7-4.7 4.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M8.6 18.5h6.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            </svg>
          </span>
          <span class="brand-name">盤根｜我的投資日誌</span>
        </NuxtLink>
        <div class="header-actions">
        <nav class="primary-nav" data-tour-primary-nav aria-label="主要導覽" @scroll="closeMoreMenu">
          <NuxtLink class="nav-link" :class="{ 'nav-link-active': routeSection === 'today' }" to="/" :aria-current="routeSection === 'today' ? 'page' : undefined">今日一覽</NuxtLink>
          <NuxtLink class="nav-link" :class="{ 'nav-link-active': routeSection === 'portfolio' }" to="/portfolio" :aria-current="routeSection === 'portfolio' ? 'page' : undefined">我的投資</NuxtLink>
          <NuxtLink class="nav-link" :class="{ 'nav-link-active': routeSection === 'goals' }" to="/goals" :aria-current="routeSection === 'goals' ? 'page' : undefined">生活目標</NuxtLink>
          <NuxtLink class="nav-link" :class="{ 'nav-link-active': routeSection === 'notes' }" to="/notes" :aria-current="routeSection === 'notes' ? 'page' : undefined">投資筆記</NuxtLink>
          <NuxtLink class="nav-link" :class="{ 'nav-link-active': routeSection === 'stock' }" to="/stock" :aria-current="routeSection === 'stock' ? 'page' : undefined">個股詳情</NuxtLink>
          <NuxtLink class="nav-link" :class="{ 'nav-link-active': routeSection === 'market' }" to="/market" :aria-current="routeSection === 'market' ? 'page' : undefined">市場背景</NuxtLink>
          <div
            class="more-menu"
            @mouseenter="handleMoreMenuHover(true)"
            @mouseleave="handleMoreMenuHover(false)"
          >
            <button
              ref="moreSummaryRef"
              type="button"
              class="nav-link more-summary"
              data-tour-more-menu
              :class="{ 'nav-link-active': isMoreSectionActive }"
              :aria-expanded="moreMenuOpen"
              aria-haspopup="true"
              @click="toggleMoreMenu"
            >{{ moreSummaryLabel }}</button>
            <div v-show="moreMenuOpen" class="more-panel" :style="morePanelStyle" role="menu" aria-label="更多功能" @click="closeMoreMenu">
              <NuxtLink class="more-link" :class="{ 'more-link-active': routeSection === 'news' }" to="/news" role="menuitem">新聞整理</NuxtLink>
              <NuxtLink class="more-link" :class="{ 'more-link-active': routeSection === 'snapshots' }" to="/snapshots" role="menuitem">資產快照</NuxtLink>
              <NuxtLink class="more-link" :class="{ 'more-link-active': routeSection === 'transactions' }" to="/transactions" role="menuitem">交易紀錄</NuxtLink>
              <NuxtLink class="more-link" :class="{ 'more-link-active': routeSection === 'attention' }" to="/attention" role="menuitem">需要留意</NuxtLink>
              <NuxtLink class="more-link" :class="{ 'more-link-active': routeSection === 'technical-analysis' }" to="/technical-analysis" role="menuitem">技術分析</NuxtLink>
              <NuxtLink v-if="currentUser && isAdmin" class="more-link" :class="{ 'more-link-active': routeSection === 'admin' }" to="/admin" role="menuitem">管理帳號與系統</NuxtLink>
            </div>
          </div>
        </nav>
        <div class="header-icons">
        <button
          type="button"
          class="theme-toggle-button"
          data-tour-theme-toggle
          :aria-label="theme === 'dark' ? '切換為淺色模式' : '切換為深色模式'"
          @click="toggleThemeQuick"
        >
          <svg v-if="theme === 'dark'" class="theme-toggle-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="4.3" stroke="currentColor" stroke-width="1.6" />
            <path d="M12 3v2.4M12 18.6V21M4.2 12H6.6M17.4 12H19.8M6.3 6.3l1.7 1.7M16 16l1.7 1.7M17.7 6.3 16 8M8 16l-1.7 1.7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
          <svg v-else class="theme-toggle-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none">
            <path d="M20 14.2A8.5 8.5 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
          </svg>
        </button>
        <div
          class="account-menu"
          @mouseenter="accountMenuOpen = true"
          @mouseleave="accountMenuOpen = false"
        >
          <button
            type="button"
            class="account-avatar-button"
            data-tour-account-menu
            :class="{ 'account-avatar-active': accountMenuOpen }"
            :aria-expanded="accountMenuOpen"
            aria-haspopup="true"
            :aria-label="currentUser ? `帳號選單・${currentUser.email}` : '登入與帳號選單'"
            @click="toggleAccountMenu"
          >
            <span v-if="authLoading" class="account-avatar-icon" aria-hidden="true">…</span>
            <span v-else-if="currentUser" class="account-avatar-initial" aria-hidden="true">{{ accountInitial }}</span>
            <svg v-else class="account-avatar-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="8" r="3.4" stroke="currentColor" stroke-width="1.6" />
              <path d="M5 19c1.4-3.6 4.2-5.4 7-5.4s5.6 1.8 7 5.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
            </svg>
            <span v-if="currentUser && isPreviewPortfolio && !dataLoading" class="account-avatar-dot" aria-hidden="true" />
          </button>
          <div v-show="accountMenuOpen" class="account-panel" role="menu" aria-label="帳號與資料狀態" @click="closeAccountMenu">
            <template v-if="currentUser">
              <p class="account-panel-label">已登入</p>
              <strong class="account-panel-email">{{ currentUser.email }}</strong>
              <p v-if="accountLoading" class="account-panel-note">正在確認帳號狀態…</p>
              <p v-else-if="accountProfile?.status === 'disabled'" class="account-panel-note account-panel-warning">帳號已停用</p>
              <p v-else-if="dataLoading" class="account-panel-note">正在把資料同步好…</p>
              <p v-else-if="isPreviewPortfolio" class="account-panel-note">目前先顯示示範資料；儲存第一筆交易後，就會建立你的雲端投資組合。</p>
              <NuxtLink class="account-panel-link" to="/account" role="menuitem">我的帳號</NuxtLink>
              <button
                type="button"
                class="portfolio-button account-panel-button"
                :disabled="authLoading || dataLoading"
                role="menuitem"
                @click.stop="handleSignOutFromMenu"
              >
                登出
              </button>
            </template>
            <template v-else>
              <p class="account-panel-label">資料會存在哪裡</p>
              <strong>現在先看示範資料；登入後才能儲存自己的投資資料。</strong>
              <button
                type="button"
                class="portfolio-button account-panel-button"
                :disabled="authLoading"
                role="menuitem"
                @click.stop="signInWithGoogle"
              >
                {{ authLoading ? '確認中…' : '用 Google 登入' }}
              </button>
            </template>
            <button
              type="button"
              class="account-panel-link account-panel-tour-restart"
              role="menuitem"
              @click.stop="restartOnboardingTour"
            >
              重新開始導覽
            </button>
            <p v-if="authError" class="account-panel-error" role="alert">{{ authError }}</p>
          </div>
        </div>
        </div>
        </div>
      </div>
    </header>

    <main id="today" class="content">
      <header class="page-head">
        <div>
          <p class="page-kicker">{{ pageKicker }}</p>
          <h1>{{ routePageMeta.title }}</h1>
          <p class="page-description">{{ routePageMeta.description }}</p>
        </div>
        <div class="head-meta">
          <span>{{ routePageMeta.kicker }}</span>
          <strong>{{ todayShortLabel }} · 台北時間</strong>
          <UiButton
            v-if="routeSection === 'today'"
            variant="outline"
            size="sm"
            class="layout-edit-button"
            data-tour-layout-edit
            type="button"
            :aria-pressed="isLayoutEditing"
            @click="toggleLayoutEditing"
          >
            {{ isLayoutEditing ? '完成調整' : '調整版面' }}
          </UiButton>
        </div>
      </header>

      <LayoutEditor
        v-if="routeSection === 'today' && isLayoutEditing"
        :layouts="layoutCatalog"
        :active-layout-id="activeLayoutId"
        :config="activeLayoutConfig"
        :dirty="layoutDirty"
        :loading="layoutLoading"
        :saving="layoutSaving"
        :storage-label="layoutStorageLabel"
        :message="layoutMessage"
        :error="layoutError"
        @select="handleLayoutSelect"
        @toggle="handleLayoutToggle"
        @move="handleLayoutMove"
        @width="handleLayoutWidth"
        @save="handleSaveLayout"
        @save-current="handleSaveCurrentLayout"
        @duplicate="handleDuplicateLayout"
        @rename="handleRenameLayout"
        @delete="handleDeleteLayout"
        @restore="restoreDefaultLayout"
      />

      <Transition name="page-turn" mode="out-in">
      <div
        :key="routeSection"
        class="dashboard"
        data-tour-dashboard
        :class="{ 'is-layout-editing': isLayoutEditing, 'has-dragging': Boolean(draggedModule), 'is-route-page': routeSection !== 'today' }"
        @mousemove="handleDashboardPointer"
        @mouseleave="resetDashboardPointer"
      >
        <h2 v-if="routeSection === 'account'" class="account-section-title">帳號</h2>
        <AccountPanel
          v-if="routeSection === 'account'"
          @deleted="signOut"
        />
        <DataExportPanel
          v-if="routeSection === 'account'"
          :client="supabase"
          :user-id="currentUser?.id ?? null"
          :enabled="isAccountActive"
        />
        <DataImportPanel
          v-if="routeSection === 'account'"
          :client="supabase"
          :user-id="currentUser?.id ?? null"
          :enabled="isAccountActive"
          @imported="handleDataImported"
        />
        <h2 v-if="routeSection === 'account'" class="account-section-title">偏好設定</h2>
        <ThemePreferences
          v-if="routeSection === 'account'"
          :enabled="isAccountActive"
          :preference="themePreference"
          :loading="themePreferenceLoading"
          :saving="themePreferenceSaving"
          :persistence-label="themePreferenceStorageLabel"
          :message="themePreferenceMessage"
          :error="themePreferenceError"
          @save="saveThemePreference"
        />
        <QuoteSourcePreferences
          v-if="routeSection === 'account'"
          :enabled="isAccountActive"
          :preferences="quoteSourcePreferences"
          :loading="quoteSourcePreferenceLoading"
          :saving="quoteSourcePreferenceSaving"
          :persistence-label="quoteSourcePreferenceStorageLabel"
          :message="quoteSourcePreferenceMessage"
          :error="quoteSourcePreferenceError"
          @save="saveQuoteSourcePreferences"
        />
        <AiPreferences
          v-if="routeSection === 'account'"
          :enabled="isAccountActive"
          :preferences="aiPreferences"
          :loading="aiPreferenceLoading"
          :saving="aiPreferenceSaving"
          :persistence-label="aiPreferenceStorageLabel"
          :message="aiPreferenceMessage"
          :error="aiPreferenceError"
          @save="saveAiPreferences"
        />
        <AdminPanel
          v-if="routeSection === 'admin'"
          :current-user-id="currentUser?.id ?? null"
        />
        <TechnicalAnalysisView v-if="routeSection === 'technical-analysis'" />
        <StockDetailView
          v-if="routeSection === 'stock'"
          :selection="stockSelection"
          :invalid-route="stockRouteInvalid"
          :suggestions="stockDetailSuggestions"
          :name="stockDetailName"
          :holding="stockDetailHolding"
          :quote="stockDetailQuote"
          :quote-loading="stockDetailQuoteLoading"
          :quote-error="stockDetailQuoteError"
          :notes="stockDetailNotes"
          :transactions="stockDetailTransactions"
          :authenticated="Boolean(currentUser)"
          :preview="isPreviewPortfolio"
          :data-loading="dataLoading"
          @search="openStockDetail"
          @refresh="refreshStockDetailQuote"
        />
        <UiCard
          as="section"
          v-if="shouldRenderModule('summary')"
          class="module summary"
          data-module-key="summary"
          data-scroll-panel
          :class="{ 'module-dragging': draggedModule === 'summary', 'module-drop-target': dropTargetModule === 'summary' }"
          :style="moduleStyle('summary')"
          :draggable="isLayoutEditing"
          :tabindex="isLayoutEditing ? 0 : -1"
          :aria-grabbed="draggedModule === 'summary'"
          aria-labelledby="summary-title"
          @dragstart="handleModuleDragStart('summary', $event)"
          @dragover="handleModuleDragOver('summary', $event)"
          @drop="handleModuleDrop('summary', $event)"
          @dragend="handleModuleDragEnd"
          @keydown="handleModuleKeydown('summary', $event)"
        >
          <div class="module-head">
            <div class="module-title">
              <span class="number" aria-hidden="true">01</span>
              <div>
                <p class="label">今天的整理</p>
                <h2 id="summary-title">AI 今日整理</h2>
              </div>
            </div>
            <div class="summary-actions">
              <button
                v-if="currentUser"
                class="portfolio-button cur-refresh"
                type="button"
                :disabled="todayConclusionLoading || dataLoading"
                @click="refreshTodayConclusion"
              >
                {{ todayConclusionLoading ? '整理今天的資料…' : '重新整理一次' }}
              </button>
              <UiBadge variant="warm">只整理資料</UiBadge>
            </div>
          </div>
          <p v-if="todayConclusionLoading" class="summary-lead">正在把今天的資料整理好…</p>
          <p v-else class="summary-lead">{{ todayConclusion.conclusion }}</p>
          <p v-if="dailyDataStatusError" class="summary-note summary-warning" role="status">{{ dailyDataStatusError }}</p>
          <p v-else-if="dailyDataStatus?.message" class="summary-note summary-warning" role="status">{{ dailyDataStatus.message }}</p>
          <p v-else-if="todayConclusionError || todayConclusionFreshnessMessage" class="summary-note summary-warning" role="status">{{ todayConclusionError || todayConclusionFreshnessMessage }}</p>
          <p v-else class="summary-note">這裡只整理目前有的資料；要不要交易，由你自己決定。</p>
          <AiConclusionTrace
            :details="todayConclusion.details"
            :format="todayConclusion.format"
            @open-source="openTodayConclusionSource"
          />
          <details v-if="todayConclusion.usedJournalEntryIds.length > 0" class="summary-details">
            <summary>本次使用的投資筆記（{{ todayConclusion.usedJournalEntryIds.length }} 則）</summary>
            <ul>
              <li v-for="id in todayConclusion.usedJournalEntryIds" :key="id">
                <a href="#notes">{{ journalEntryLabel(id) }}</a>
              </li>
            </ul>
          </details>
          <div class="summary-meta" aria-label="AI 整理資料">
            <div class="meta-cell"><span>整理時間</span><strong>{{ todayConclusion.generatedAt ? formatTransactionDate(todayConclusion.generatedAt) : '尚未整理' }}</strong></div>
            <div class="meta-cell"><span>使用資料</span><strong>{{ quoteUpdatedAt ? `行情 ${formatTransactionDate(quoteUpdatedAt)}` : '目前載入的投資組合' }}</strong></div>
            <div class="meta-cell"><span>整理狀態</span><strong :class="{ good: !todayConclusionError && !todayConclusionLoading && Boolean(todayConclusion.generatedAt) }">{{ todayConclusionLoading ? '整理中' : todayConclusionError ? '需要再試' : todayConclusion.generatedAt ? '已整理' : '登入後可用' }}</strong></div>
            <div class="meta-cell"><span>每日整理</span><strong :class="{ good: dailyDataStatus?.overallStatus === 'success' }">{{ dailyDataStatusLoading ? '讀取中' : dailyDataStatus ? `${dailyStatusLabel(dailyDataStatus.overallStatus)} · ${formatJournalDate(dailyDataStatus.statusDate)}` : '還沒執行' }}</strong></div>
            <div class="meta-cell"><span>整理來源</span><strong>{{ todayConclusion.source === 'daily_batch' ? '每日整理' : todayConclusion.source === 'live' ? '即時整理' : '尚未整理' }}</strong></div>
          </div>
        </UiCard>

        <NewsDigest
          v-if="shouldRenderModule('news')"
          data-scroll-panel
          data-module-key="news"
          :class="{ 'module-dragging': draggedModule === 'news', 'module-drop-target': dropTargetModule === 'news' }"
          :style="moduleStyle('news')"
          :draggable="isLayoutEditing"
          :tabindex="isLayoutEditing ? 0 : -1"
          :aria-grabbed="draggedModule === 'news'"
          :articles="newsArticles"
          :summary="newsSummary"
          :loading="newsLoading"
          :error="newsError"
          :fetched-at="newsFetchedAt"
          :stale="newsNeedsRefresh"
          :stale-message="newsFreshnessMessage"
          @refresh="refreshNewsData"
          @dragstart="handleModuleDragStart('news', $event)"
          @dragover="handleModuleDragOver('news', $event)"
          @drop="handleModuleDrop('news', $event)"
          @dragend="handleModuleDragEnd"
          @keydown="handleModuleKeydown('news', $event)"
        />

        <div class="two-column">
          <section
            v-if="shouldRenderModule('portfolio')"
            id="portfolio"
            class="module portfolio-polaroid"
            data-module-key="portfolio"
            data-scroll-panel
            :class="{ 'module-dragging': draggedModule === 'portfolio', 'module-drop-target': dropTargetModule === 'portfolio' }"
            :style="moduleStyle('portfolio')"
            :draggable="isLayoutEditing"
            :tabindex="isLayoutEditing ? 0 : -1"
            :aria-grabbed="draggedModule === 'portfolio'"
            aria-labelledby="portfolio-title"
            :aria-busy="dataLoading"
            @dragstart="handleModuleDragStart('portfolio', $event)"
            @dragover="handleModuleDragOver('portfolio', $event)"
            @drop="handleModuleDrop('portfolio', $event)"
            @dragend="handleModuleDragEnd"
            @keydown="handleModuleKeydown('portfolio', $event)"
          >
            <div class="module-head">
              <div class="module-title">
                <span class="number" aria-hidden="true">02</span>
                <div>
                  <p class="label">現在的配置</p>
                  <h2 id="portfolio-title">現在的投資配置</h2>
                </div>
              </div>
              <div class="portfolio-actions">
                <button
                  v-if="currentUser"
                  class="portfolio-button cur-refresh"
                  type="button"
                  :disabled="dataLoading || portfolioRefreshLoading"
                  @click="refreshPortfolioData"
                >
                  {{ portfolioRefreshLoading ? '更新中…' : '更新行情' }}
                </button>
                <NuxtLink class="portfolio-button cur-expand" to="/transactions">看交易紀錄</NuxtLink>
                <label class="currency-setting" for="display-currency">
                  <span>總額用</span>
                  <select
                    id="display-currency"
                    v-model="displayCurrency"
                    :disabled="dataLoading || displayCurrencySaving"
                    @change="saveDisplayCurrency(displayCurrency)"
                  >
                    <option value="TWD">台幣 TWD</option>
                    <option value="USD">美元 USD</option>
                  </select>
                </label>
                <span class="tag">{{ dataLoading ? '同步中…' : isPreviewPortfolio ? '示範畫面' : '已儲存' }}</span>
              </div>
            </div>

            <div class="portfolio-rate" role="status">
              <template v-if="exchangeRate && effectiveUsdToTwd">
                <span>匯率 1 USD = {{ formatExchangeRate(effectiveUsdToTwd) }} TWD</span>
                <span v-if="exchangeRate.rateDate">匯率日期 {{ exchangeRate.rateDate.replaceAll('-', '.') }}</span>
                <span>來源：{{ exchangeRate.source }}</span>
              </template>
              <span v-else>匯率還沒取得，暫時無法換算台、美資產。</span>
              <span v-if="exchangeRate && exchangeRate.warning" class="portfolio-rate-warning">{{ exchangeRate.warning }}</span>
            </div>
            <p v-if="exchangeRateError" class="data-warning" role="status">{{ exchangeRateError }}</p>
            <p v-else-if="exchangeRateStale" class="data-warning" role="status">匯率日期比較早，換算結果可能不是最新。</p>
            <p v-if="displayCurrencyError" class="form-message form-message-error" role="alert">{{ displayCurrencyError }}</p>

            <p v-if="dataLoading" class="data-status" role="status">正在載入你的投資資料…</p>

            <template v-else>
            <template v-if="portfolioSummary">
            <div class="metric-row">
              <div>
                <p class="metric-label">目前總額</p>
                <p class="metric">{{ formatMoney(portfolioSummary.totalValue, portfolioSummary.displayCurrency) }}</p>
              </div>
            </div>

            <svg
              class="allocation-pie-svg"
              viewBox="0 0 220 220"
              role="img"
              :aria-label="`投資配置圖，共 ${allocationSegments.length} 個可查看項目`"
            >
              <a
                v-for="segment in allocationSegments"
                :key="segment.key"
                class="allocation-pie-link"
                :href="segment.href"
                  :aria-label="`查看 ${segment.label} 的詳細狀態`"
              >
                <path
                  class="allocation-pie-segment"
                  :d="segment.path"
                  :fill="segment.color"
                ></path>
              </a>
            </svg>
            <div class="allocation-note">
              <span v-for="(holding, index) in portfolioSummary.holdings" :key="`legend-${holdingKey(holding.market, holding.symbol)}`">
                <i class="allocation-dot" :style="{ backgroundColor: allocationColor(index) }" aria-hidden="true"></i>
                {{ holdingNames[holdingKey(holding.market, holding.symbol)] ?? holding.symbol }} {{ formatPercent(holding.allocation) }}
              </span>
              <span>
                <i class="allocation-dot allocation-cash-dot" aria-hidden="true"></i>
                可用現金 {{ formatPercent(portfolioSummary.cashAllocation) }}
              </span>
            <a class="allocation-detail-link" href="#portfolio-details">看持股明細</a>
            </div>

            <div id="portfolio-details" class="portfolio-details">
              <div v-if="portfolioSummary.holdings.length > 0" class="holdings">
                <NuxtLink
                  v-for="holding in portfolioSummary.holdings"
                  :key="holdingKey(holding.market, holding.symbol)"
                  :to="stockDetailPath({ market: holding.market, symbol: holding.symbol })"
                  class="holding holding-clickable"
                  :aria-label="`查看 ${holding.symbol} 的個股明細`"
                >
                  <div>
                    <strong>{{ holdingNames[holdingKey(holding.market, holding.symbol)] ?? holding.symbol }}</strong>
                    <span>{{ holding.symbol }} · 持有 {{ formatQuantity(holding.quantity) }} 股</span>
                    <span>現價 {{ formatMoney(holding.currentPrice, holding.currency) }} · 平均成本 {{ formatMoney(holding.averageCost, holding.currency) }}</span>
                    <span>行情來源 {{ holdingQuoteSourceLabel(holdingKey(holding.market, holding.symbol)) }}</span>
                    <span>資料日期 {{ holdingQuoteDateLabel(holdingKey(holding.market, holding.symbol)) }}</span>
                    <span v-if="quoteStaleKeys.has(holdingKey(holding.market, holding.symbol))" class="holding-warning">行情日期比較早</span>
                  </div>
                  <div class="holding-value">
                    <strong>{{ formatMoney(holding.marketValue, holding.currency) }}</strong>
                    <span>占比 {{ formatPercent(holding.allocation) }}</span>
                    <span>未實現 {{ formatSignedMoney(holding.unrealizedPnl, holding.currency) }}</span>
                  </div>
                </NuxtLink>
              </div>
              <p v-else class="portfolio-empty-copy">還沒有持股；完成第一筆買入後，會在這裡看到。</p>
              <div id="portfolio-cash-details" class="holding cash-detail">
                <div>
                  <strong>可用現金</strong>
                  <span>台幣 {{ formatMoney(portfolio.cash.TWD, 'TWD') }} · 美元 {{ formatMoney(portfolio.cash.USD, 'USD') }}</span>
                </div>
                <div class="holding-value">
                  <strong>{{ formatMoney(portfolioSummary.cashValue, portfolioSummary.displayCurrency) }}</strong>
                  <span>占比 {{ formatPercent(portfolioSummary.cashAllocation) }}</span>
                </div>
              </div>
            </div>
            <p class="footnote">每檔持股用原始幣別顯示；總額和配置會換算成{{ currencyLabel(portfolioSummary.displayCurrency) }}。</p>
            </template>
            <p v-else class="data-status" role="status">匯率還沒取得，暫時算不出投資組合總額；取得後會自動更新。</p>
            <p v-if="quoteLoading" class="data-status" role="status">正在更新行情…</p>
            <p v-else-if="quoteError" class="data-warning" role="status">{{ quoteError }}</p>
            <p v-else-if="quoteFreshnessMessage" class="data-warning" role="status">{{ quoteFreshnessMessage }}</p>
            <p v-else-if="quoteUpdatedAt" class="footnote">行情更新於 {{ formatTransactionDate(quoteUpdatedAt) }}；來源：{{ quoteSourceLabel }}；收盤後會顯示最近一筆可用價格。</p>
            </template>
          </section>

          <section
          v-if="shouldRenderModule('goals')"
            id="goals"
            class="module goal"
            data-module-key="goals"
            data-scroll-panel
            :class="{ 'module-dragging': draggedModule === 'goals', 'module-drop-target': dropTargetModule === 'goals' }"
            :style="moduleStyle('goals')"
            :draggable="isLayoutEditing"
            :tabindex="isLayoutEditing ? 0 : -1"
            :aria-grabbed="draggedModule === 'goals'"
            aria-labelledby="goal-title"
            @dragstart="handleModuleDragStart('goals', $event)"
            @dragover="handleModuleDragOver('goals', $event)"
            @drop="handleModuleDrop('goals', $event)"
            @dragend="handleModuleDragEnd"
            @keydown="handleModuleKeydown('goals', $event)"
          >
            <div class="module-head">
              <div class="module-title">
                <span class="number" aria-hidden="true">03</span>
                <div>
                  <p class="label">生活裡想完成的事</p>
                  <h2 id="goal-title">生活目標</h2>
                </div>
              </div>
              <div class="portfolio-actions">
                <button v-if="currentUser" class="portfolio-button cur-add" type="button" @click="toggleGoalForm">
                  {{ showGoalForm ? '收起設定' : '新增目標' }}
                </button>
                <span class="tag">{{ currentUser ? goalCountLabel : '示範目標' }}</span>
              </div>
            </div>

            <p v-if="goalLoading" class="data-status" role="status">正在載入你的生活目標…</p>
            <template v-else>
              <GoalForm
                v-if="currentUser && showGoalForm"
                :goal="editingGoal"
                :saving="goalSaving"
                :error="goalError"
                @save="saveGoal"
                @cancel="cancelGoalForm"
              />
              <p v-if="goalError && !showGoalForm" class="form-message form-message-error" role="alert">{{ goalError }}</p>
              <p v-if="goalSuccess" class="form-message form-message-success" role="status">{{ goalSuccess }}</p>
              <GoalList
                :goals="goals"
                :deleting-id="deletingGoalId"
                :editable="Boolean(currentUser)"
                @edit="startGoalEdit"
                @delete="deleteGoal"
              />
            </template>
            <p class="footnote">生活目標用台幣記錄；這裡只記目前走到哪裡，不估算達成機率。</p>
          </section>
        </div>

        <section
          v-if="shouldRenderModule('snapshots')"
          id="snapshots"
          class="module snapshot-module"
          data-module-key="snapshots"
          data-scroll-panel
          :class="{ 'module-dragging': draggedModule === 'snapshots', 'module-drop-target': dropTargetModule === 'snapshots' }"
          :style="moduleStyle('snapshots')"
          :draggable="isLayoutEditing"
          :tabindex="isLayoutEditing ? 0 : -1"
          :aria-grabbed="draggedModule === 'snapshots'"
          aria-labelledby="snapshots-title"
          :aria-busy="snapshotLoading"
          @dragstart="handleModuleDragStart('snapshots', $event)"
          @dragover="handleModuleDragOver('snapshots', $event)"
          @drop="handleModuleDrop('snapshots', $event)"
          @dragend="handleModuleDragEnd"
          @keydown="handleModuleKeydown('snapshots', $event)"
        >
          <div class="module-head">
            <div class="module-title">
              <span class="number" aria-hidden="true">06</span>
              <div>
                <p class="label">每天留下一筆</p>
                <h2 id="snapshots-title">每日資產快照</h2>
              </div>
            </div>
            <span class="tag">依日期查看</span>
          </div>
          <SnapshotRangeForm :key="currentUser?.id ?? 'guest'" :range="snapshotRange" :disabled="snapshotLoading || !currentUser" @apply="changeSnapshotRange" />
          <p class="footnote">查詢期間：{{ snapshotRange.start }} ～ {{ snapshotRange.end }}（含起訖日）。只顯示實際有紀錄的日期，不補值。</p>
          <p v-if="snapshotLoading" class="data-status" role="status">正在載入資產快照…</p>
          <AssetSnapshotChart v-else-if="!snapshotError && assetSnapshots.length" :snapshots="assetSnapshots" :display-currency="displayCurrency" />
          <p v-else-if="!snapshotError" class="data-status" role="status">{{ currentUser ? '這段期間沒有資產快照，可以換個日期範圍查看。' : '登入後就能查看自己的資產快照。' }}</p>
          <p v-if="snapshotError" class="form-message form-message-error" role="alert">{{ snapshotError }}</p>
          <p class="footnote">登入並更新行情後，每天會留下一筆 TWD 基準值和當日匯率；切換顯示幣別不會改寫歷史資料。</p>
        </section>

        <section
          v-if="shouldRenderModule('transactions')"
          id="transactions"
          class="module transaction-empty"
          data-module-key="transactions"
          data-scroll-panel
          :class="{ 'module-dragging': draggedModule === 'transactions', 'module-drop-target': dropTargetModule === 'transactions' }"
          :style="moduleStyle('transactions')"
          :draggable="isLayoutEditing"
          :tabindex="isLayoutEditing ? 0 : -1"
          :aria-grabbed="draggedModule === 'transactions'"
          aria-labelledby="transactions-title"
          @dragstart="handleModuleDragStart('transactions', $event)"
          @dragover="handleModuleDragOver('transactions', $event)"
          @drop="handleModuleDrop('transactions', $event)"
          @dragend="handleModuleDragEnd"
          @keydown="handleModuleKeydown('transactions', $event)"
        >
          <div class="module-head">
            <div class="module-title">
              <span class="number" aria-hidden="true">07</span>
              <div>
                <p class="label">把做過的事留好</p>
                <h2 id="transactions-title">交易紀錄</h2>
              </div>
            </div>
            <div class="portfolio-actions">
              <button class="portfolio-button cur-add" type="button" @click="toggleTradeForm">
                {{ showTradeForm ? '收起設定' : '記一筆交易' }}
              </button>
              <span class="tag">{{ transactionCountLabel }}</span>
            </div>
          </div>

          <div v-if="currentUser && initialPortfolio && !editingInitialPortfolio" class="initial-portfolio-summary">
            <div>
              <strong>起算資產已設定・第 {{ initialPortfolioVersion }} 版</strong>
              <span>這是起算資產，不代表完整交易歷史。起算日期 {{ initialPortfolioDate }}；目前有效的交易會從這個基準重新算。</span>
            </div>
            <button class="transaction-edit-button" type="button" @click="startInitialPortfolioEdit">修改起算資產</button>
          </div>
          <InitialPortfolioForm
            v-if="currentUser && (!initialPortfolio || editingInitialPortfolio)"
            :saving="settingInitialPortfolio"
            :error="tradeError"
            :initial-state="initialPortfolio"
            :initial-date="initialPortfolioDate"
            :editing="Boolean(initialPortfolio)"
            @save="saveInitialPortfolio"
            @cancel="cancelInitialPortfolioEdit"
          />
          <TradeForm
            v-else-if="showTradeForm"
            :transaction="editingTransaction"
            :saving="savingTrade || authLoading || dataLoading"
            :error="tradeError"
            :minimum-date="initialPortfolioDate"
            @save="editingTransaction ? updateTransaction($event) : submitTrade($event)"
            @cancel="cancelTransactionEdit"
          />
          <p v-else-if="tradeError" class="form-message form-message-error" role="alert">{{ tradeError }}</p>
          <p v-if="tradeSuccess" class="form-message form-message-success" role="status">{{ tradeSuccess }}</p>

          <TransactionList
            :transactions="transactions"
            :processing-id="processingTransactionId"
            :editable="Boolean(currentUser && initialPortfolio)"
            @edit="startTransactionEdit"
            @void="voidTransaction"
            @restore="restoreTransaction"
          />
          <p v-if="currentTransactionCount === 0" class="transaction-empty-copy">{{ isPreviewPortfolio ? '現在看到的是示範資料；登入後記下一筆交易，就能開始建立自己的紀錄。' : '還沒有交易紀錄；之後新增的買進或賣出會顯示在這裡。' }}</p>
          <p class="footnote">{{ currentUser && !isPreviewPortfolio ? '交易資料會儲存在你的雲端帳戶；編輯會留下舊版本，作廢也不會刪掉紀錄。' : '今天沒有交易也沒關係，有交易時再記就好。' }}</p>

          <RealizedPnlSummary
            v-if="currentUser && initialPortfolio"
            :report="realizedPnlReport"
          />

          <AnnualizedReturnSummary
            v-if="currentUser && initialPortfolio"
            :report="investmentReturnReport"
          />

          <div class="cash-dividend-module">
            <div class="cash-dividend-head">
              <div>
                <h3>現金股利</h3>
                <p>有實際入帳時記下來，金額會按入帳日期加入對應幣別現金。</p>
              </div>
              <div class="portfolio-actions">
                <button class="portfolio-button cur-add" type="button" @click="toggleCashDividendForm">
                  {{ showCashDividendForm ? '收起設定' : '記一筆現金股利' }}
                </button>
                <span class="tag">{{ cashDividendCountLabel }}</span>
              </div>
            </div>
            <CashDividendForm
              v-if="showCashDividendForm && currentUser && initialPortfolio"
              :dividend="editingCashDividend"
              :saving="savingCashDividend || authLoading || dataLoading"
              :error="cashDividendError"
              :minimum-date="initialPortfolioDate"
              @save="editingCashDividend ? updateCashDividend($event) : submitCashDividend($event)"
              @cancel="cancelCashDividendEdit"
            />
            <p v-else-if="cashDividendError" class="form-message form-message-error" role="alert">{{ cashDividendError }}</p>
            <p v-if="cashDividendSuccess" class="form-message form-message-success" role="status">{{ cashDividendSuccess }}</p>
            <CashDividendList
              :dividends="cashDividends"
              :processing-id="processingCashDividendId"
              :editable="Boolean(currentUser && initialPortfolio)"
              @edit="startCashDividendEdit"
              @void="voidCashDividend"
              @restore="restoreCashDividend"
            />
            <p class="footnote">現金股利使用你輸入的實際入帳總額；不自動推估每股股利、預扣稅或其他公司事件。</p>
          </div>

          <div class="cash-dividend-module corporate-event-module">
            <div class="cash-dividend-head">
              <div>
                <h3>企業事件</h3>
                <p>記下股票股利、拆股／合併或除權息；系統會按生效時間重算後續持股、現金與交易成本。</p>
              </div>
              <div class="portfolio-actions">
                <button class="portfolio-button" type="button" @click="toggleCorporateEventForm">
                  {{ showCorporateEventForm ? '收起設定' : '記一筆企業事件' }}
                </button>
                <span class="tag">{{ corporateEventCountLabel }}</span>
              </div>
            </div>
            <CorporateEventForm
              v-if="showCorporateEventForm && currentUser && initialPortfolio"
              :event="editingCorporateEvent"
              :saving="savingCorporateEvent || authLoading || dataLoading"
              :error="corporateEventError"
              :minimum-date="initialPortfolioDate"
              @save="editingCorporateEvent ? updateCorporateEvent($event) : submitCorporateEvent($event)"
              @cancel="cancelCorporateEventEdit"
            />
            <p v-else-if="corporateEventError" class="form-message form-message-error" role="alert">{{ corporateEventError }}</p>
            <p v-if="corporateEventSuccess" class="form-message form-message-success" role="status">{{ corporateEventSuccess }}</p>
            <CorporateEventList
              :events="corporateEvents"
              :processing-id="processingCorporateEventId"
              :editable="Boolean(currentUser && initialPortfolio)"
              @edit="startCorporateEventEdit"
              @void="voidCorporateEvent"
              @restore="restoreCorporateEvent"
            />
            <p class="footnote">原始企業事件會保留；編輯會建立新版，作廢不會刪除紀錄。除權息現金金額以實際入帳總額記錄。</p>
          </div>
        </section>

        <section
          v-if="shouldRenderModule('notes')"
          id="notes"
          class="module journal-module"
          data-module-key="notes"
          data-scroll-panel
          :class="{ 'module-dragging': draggedModule === 'notes', 'module-drop-target': dropTargetModule === 'notes' }"
          :style="moduleStyle('notes')"
          :draggable="isLayoutEditing"
          :tabindex="isLayoutEditing ? 0 : -1"
          :aria-grabbed="draggedModule === 'notes'"
          aria-labelledby="notes-title"
          @dragstart="handleModuleDragStart('notes', $event)"
          @dragover="handleModuleDragOver('notes', $event)"
          @drop="handleModuleDrop('notes', $event)"
          @dragend="handleModuleDragEnd"
          @keydown="handleModuleKeydown('notes', $event)"
        >
          <div class="module-head">
            <div class="module-title">
              <span class="number" aria-hidden="true">08</span>
              <div>
                <p class="label">留給自己的話</p>
                <h2 id="notes-title">投資筆記</h2>
              </div>
            </div>
            <span class="tag">{{ currentUser ? `${journalEntries.length} 篇` : '登入後可儲存' }}</span>
          </div>

          <p class="journal-intro">今天沒有交易也沒關係，可以記下看到的事、當下的感受，或想留給未來自己的提醒。</p>

          <form v-if="currentUser" class="journal-form" @submit.prevent="saveJournalEntry">
            <div class="journal-field">
              <label for="journal-date">日期</label>
              <input id="journal-date" v-model="journalForm.entryDate" type="date" required>
            </div>
            <div class="journal-target-fields">
              <div class="journal-field">
                <label for="journal-market">關聯標的（可不填）</label>
                <select id="journal-market" v-model="journalForm.market" @change="handleJournalMarketChange">
                  <option value="">不指定標的</option>
                  <option value="TW">台股 TW</option>
                  <option value="US">美股 US</option>
                </select>
              </div>
              <div class="journal-field">
                <label for="journal-symbol">股票／ETF 代號</label>
                <input id="journal-symbol" v-model="journalForm.symbol" type="text" maxlength="20" autocomplete="off" spellcheck="false" :disabled="!journalForm.market" placeholder="例如 2330 或 VOO">
              </div>
              <p class="journal-target-help">關聯後會在個股詳情集中顯示；不指定也可以。</p>
            </div>
            <div class="journal-field journal-content-field">
              <label for="journal-content">今天想留下什麼？</label>
              <textarea id="journal-content" v-model="journalForm.content" rows="4" maxlength="2000" placeholder="例如：今天沒有交易，但我發現自己看到下跌時有點焦慮。" required></textarea>
            </div>
            <button
              class="portfolio-button journal-submit"
              :class="editingJournalId ? 'cur-edit' : 'cur-add'"
              type="submit"
              :disabled="journalLoading || journalSaving || dataLoading"
            >
              {{ journalSaving ? '儲存中…' : editingJournalId ? '更新筆記' : '儲存筆記' }}
            </button>
            <button v-if="editingJournalId" class="journal-cancel-button" type="button" :disabled="journalSaving" @click="cancelJournalEdit">取消編輯</button>
          </form>
          <p v-else class="transaction-empty-copy">用 Google 登入後，就能留下投資筆記；今天沒有交易也可以寫。</p>
          <p v-if="journalError" class="form-message form-message-error" role="alert">{{ journalError }}</p>
          <p v-if="journalSuccess" class="form-message form-message-success" role="status">{{ journalSuccess }}</p>

          <div v-if="journalEntries.length > 0" class="journal-list">
            <article :id="`journal-entry-${entry.id}`" v-for="entry in journalEntries" :key="entry.id" class="journal-entry">
              <div class="journal-entry-head">
                <time :datetime="entry.entryDate">{{ formatJournalDate(entry.entryDate) }}</time>
                <span>{{ entry.market && entry.symbol ? `${entry.market === 'TW' ? '台股' : '美股'} · ${entry.symbol}` : '未指定標的' }}</span>
                <span>更新於 {{ formatTransactionDate(entry.updatedAt) }}</span>
              </div>
              <p>{{ entry.content }}</p>
              <div v-if="entry.aiSummary" class="journal-ai-summary">
                <span>AI 幫你抓一句重點</span>
                <p>{{ entry.aiSummary }}</p>
              </div>
              <div class="journal-entry-actions">
                <div class="journal-entry-tools">
                  <button class="journal-edit-button" type="button" @click="startJournalEdit(entry)">編輯</button>
                  <button
                    class="journal-edit-button journal-ai-button"
                    type="button"
                    :disabled="summarizingJournalId === entry.id"
                    @click="summarizeJournalEntry(entry)"
                  >
                    {{ summarizingJournalId === entry.id ? '整理中…' : entry.aiSummary ? '重新整理這句' : '請 AI 整理一句' }}
                  </button>
                </div>
                <div class="journal-danger-zone">
                  <span>Danger Zone</span>
                  <button
                    class="journal-delete-button"
                    type="button"
                    :disabled="deletingJournalId === entry.id"
                    @click="deleteJournalEntry(entry)"
                  >
                    {{ deletingJournalId === entry.id ? '刪除中…' : '刪除' }}
                  </button>
                </div>
              </div>
            </article>
          </div>
          <p v-else-if="currentUser && !journalLoading" class="transaction-empty-copy">還沒有投資筆記，今天先留下一小段也可以。</p>
          <p v-if="journalLoading" class="footnote">正在載入你的投資筆記…</p>
        </section>

        <div class="lower-grid">
          <section
            v-if="shouldRenderModule('attention')"
            id="attention"
            class="module"
            data-module-key="attention"
            data-scroll-panel
            :class="{ 'module-dragging': draggedModule === 'attention', 'module-drop-target': dropTargetModule === 'attention' }"
            :style="moduleStyle('attention')"
            :draggable="isLayoutEditing"
            :tabindex="isLayoutEditing ? 0 : -1"
            :aria-grabbed="draggedModule === 'attention'"
            aria-labelledby="attention-title"
            :aria-busy="watchLoading"
            @dragstart="handleModuleDragStart('attention', $event)"
            @dragover="handleModuleDragOver('attention', $event)"
            @drop="handleModuleDrop('attention', $event)"
            @dragend="handleModuleDragEnd"
            @keydown="handleModuleKeydown('attention', $event)"
          >
            <div class="module-head">
              <div class="module-title">
                <span class="number" aria-hidden="true">04</span>
                <div>
                  <p class="label">先寫下想看的事</p>
                  <h2 id="attention-title">需要留意</h2>
                </div>
              </div>
              <div class="portfolio-actions">
                <button v-if="currentUser" class="portfolio-button cur-add" type="button" @click="toggleWatchForm">
                  {{ showWatchForm ? '收起設定' : '設定條件' }}
                </button>
                <span class="tag">{{ currentUser ? watchCountLabel : '示範條件' }}</span>
              </div>
            </div>

            <p v-if="watchLoading" class="data-status" role="status">正在載入你想留意的條件…</p>
            <template v-else>
              <WatchConditionForm
                v-if="currentUser && showWatchForm"
                :saving="watchSaving"
                :error="watchError"
                @save="saveWatchCondition"
                @cancel="cancelWatchForm"
              />
              <p v-if="watchError && !showWatchForm" class="form-message form-message-error" role="alert">{{ watchError }}</p>
              <p v-if="watchSuccess" class="form-message form-message-success" role="status">{{ watchSuccess }}</p>
              <WatchConditionList
                :conditions="watchConditions"
                :prices="marketPrices"
                :quote-updated-at="quoteUpdatedAt"
                :editable="Boolean(currentUser)"
                :updating-id="updatingWatchConditionId"
                @mark-viewed="markWatchConditionViewed"
                @toggle-enabled="toggleWatchConditionEnabled"
              />
            </template>
            <p class="footnote">這裡記下你想回來看的條件；系統只用每日收盤價判定，不替你做風險判斷。</p>
          </section>

          <section
            v-if="shouldRenderModule('market')"
            class="module"
            data-module-key="market"
            data-scroll-panel
            :class="{ 'module-dragging': draggedModule === 'market', 'module-drop-target': dropTargetModule === 'market' }"
            :style="moduleStyle('market')"
            :draggable="isLayoutEditing"
            :tabindex="isLayoutEditing ? 0 : -1"
            :aria-grabbed="draggedModule === 'market'"
            aria-labelledby="market-title"
            :aria-busy="marketBackgroundLoading"
            @dragstart="handleModuleDragStart('market', $event)"
            @dragover="handleModuleDragOver('market', $event)"
            @drop="handleModuleDrop('market', $event)"
            @dragend="handleModuleDragEnd"
            @keydown="handleModuleKeydown('market', $event)"
          >
            <div class="module-head">
              <div class="module-title">
                <span class="number" aria-hidden="true">05</span>
                <div>
                  <p class="label">看看今天的市場</p>
                  <h2 id="market-title">市場背景</h2>
                </div>
              </div>
              <span class="tag">台股／美股</span>
            </div>

            <MarketBackground
              :data="marketBackground"
              :loading="marketBackgroundLoading"
              :error="marketBackgroundError"
              :stale-indicators="marketBackgroundStaleIndicators"
              @refresh="refreshMarketBackground"
            />
            <p class="footnote">市場背景提供指標和日期；這裡不把它們合成一個分數。</p>
          </section>
        </div>
      </div>
      </Transition>

      <footer class="footer">
        <span>看完今天的資料，就先去過你的生活。</span>
        <span>每個區塊都會標示資料日期和來源。</span>
      </footer>
    </main>
    <div class="route-outlet" aria-hidden="true"><NuxtPage /></div>

    <OnboardingTourOverlay
      :step="onboardingStep"
      :step-index="onboardingStepIndex"
      :total-steps="onboardingTotalSteps"
      :target-rect="onboardingTargetRect"
      @next="nextOnboardingStep"
      @prev="prevOnboardingStep"
      @skip="skipOnboardingTour"
    />
  </div>
</template>

<style>
/* ============================================================
   設計系統 — 取自 Claude Design「晨間投資日誌」prototype
   （uploads/investment-journal-montage-prototype.html）
   ============================================================ */
:root {
  --canvas: #F7F5F0;
  --surface: #FBFAF6;
  --paper: var(--canvas);
  --paper-deep: #EFEBE1;
  --card: var(--surface);
  --card-foreground: var(--ink);
  --ink: #3E3B35;
  --foreground: var(--ink);
  --muted: #68645D;
  --muted-foreground: var(--muted);
  --quiet: var(--muted);
  --line: #DDDAD0;
  --line-light: var(--line);
  --border: var(--line);
  --green: #547365;
  --leaf: var(--green);
  --primary: var(--green);
  --primary-foreground: var(--surface);
  --green-soft: #EEF2ED;
  --leaf-soft: var(--green-soft);
  --ochre: #7A5E47;
  --ochre-soft: #F1E9DF;
  --terracotta: #A83B32;
  --terracotta-soft: #F6E7E4;
  --sky: #5E7F8C;
  --sky-soft: #E9EFF1;
  --accent-blue: var(--sky);
  --accent-coral: var(--terracotta);
  --sun: var(--ochre);
  --green-line: #8EA094;
  --grid-line: rgba(120, 150, 190, .16);
  --radius: 2px;
  --shadow-x: 0px;
  --shadow-y: 0px;
  --sans: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans TC", sans-serif;
  --serif: "Noto Serif TC", "Songti TC", Georgia, serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

  --cur-expand: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzU0NzM2NSIgc3Ryb2tlLXdpZHRoPSIxLjciLz48L3N2Zz4=") 12 12, pointer;
  --cur-refresh: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBkPSJNNi4zIDkuOGE2IDYgMCAwIDEgMTAuNi0yLjYiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzU0NzM2NSIgc3Ryb2tlLXdpZHRoPSIxLjYiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjxwYXRoIGQ9Ik0xNy43IDE0LjJhNiA2IDAgMCAxLTEwLjYgMi42IiBmaWxsPSJub25lIiBzdHJva2U9IiM1NDczNjUiIHN0cm9rZS13aWR0aD0iMS42IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48cGF0aCBkPSJNMTcuNiA0LjZ2NC4yaC00LjIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzU0NzM2NSIgc3Ryb2tlLXdpZHRoPSIxLjYiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwYXRoIGQ9Ik02LjQgMTkuNHYtNC4yaDQuMiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjNTQ3MzY1IiBzdHJva2Utd2lkdGg9IjEuNiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PC9zdmc+") 12 12, pointer;
  --cur-add: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzdBNUU0NyIgc3Ryb2tlLXdpZHRoPSIxLjciLz48cGF0aCBkPSJNMTIgOHY4TTggMTJoOCIgc3Ryb2tlPSIjN0E1RTQ3IiBzdHJva2Utd2lkdGg9IjEuNyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PC9zdmc+") 12 12, pointer;
  --cur-edit: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzVFN0Y4QyIgc3Ryb2tlLXdpZHRoPSIxLjciLz48cGF0aCBkPSJNMTQuMSA3LjdhMS4zNSAxLjM1IDAgMCAxIDEuOSAxLjlMOS43IDE1LjlsLTIuNS42LjYtMi41eiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjNUU3RjhDIiBzdHJva2Utd2lkdGg9IjEuMjUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjwvc3ZnPg==") 12 12, pointer;
  --cur-delete: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI0E4M0IzMiIgc3Ryb2tlLXdpZHRoPSIxLjciLz48cGF0aCBkPSJNOS4yIDkuMmw1LjYgNS42TTE0LjggOS4ybC01LjYgNS42IiBzdHJva2U9IiNBODNCMzIiIHN0cm9rZS13aWR0aD0iMS43IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48L3N2Zz4=") 12 12, pointer;
}

:root:not([data-theme="light"]) {
  @media (prefers-color-scheme: dark) {
    --canvas: #1B1A17;
    --surface: #242320;
    --ink: #ECE7DD;
    --muted: #A29B8F;
    --line: #3B382F;
    --green: #8FB39C;
    --green-soft: #26312A;
    --ochre: #D0A377;
    --ochre-soft: #33291E;
    --terracotta: #E2938A;
    --terracotta-soft: #3A2422;
    --sky: #9FC2CE;
    --sky-soft: #1F2C2F;
    --green-line: #6C8A78;
    --grid-line: rgba(130, 160, 210, .10);
    --paper-deep: #242320;

    --cur-expand: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzhGQjM5QyIgc3Ryb2tlLXdpZHRoPSIxLjciLz48L3N2Zz4=") 12 12, pointer;
    --cur-refresh: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBkPSJNNi4zIDkuOGE2IDYgMCAwIDEgMTAuNi0yLjYiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzhGQjM5QyIgc3Ryb2tlLXdpZHRoPSIxLjYiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjxwYXRoIGQ9Ik0xNy43IDE0LjJhNiA2IDAgMCAxLTEwLjYgMi42IiBmaWxsPSJub25lIiBzdHJva2U9IiM4RkIzOUMiIHN0cm9rZS13aWR0aD0iMS42IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48cGF0aCBkPSJNMTcuNiA0LjZ2NC4yaC00LjIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzhGQjM5QyIgc3Ryb2tlLXdpZHRoPSIxLjYiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwYXRoIGQ9Ik02LjQgMTkuNHYtNC4yaDQuMiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjOEZCMzlDIiBzdHJva2Utd2lkdGg9IjEuNiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PC9zdmc+") 12 12, pointer;
    --cur-add: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI0QwQTM3NyIgc3Ryb2tlLXdpZHRoPSIxLjciLz48cGF0aCBkPSJNMTIgOHY4TTggMTJoOCIgc3Ryb2tlPSIjRDBBMzc3IiBzdHJva2Utd2lkdGg9IjEuNyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PC9zdmc+") 12 12, pointer;
    --cur-edit: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzlGQzJDRSIgc3Ryb2tlLXdpZHRoPSIxLjciLz48cGF0aCBkPSJNMTQuMSA3LjdhMS4zNSAxLjM1IDAgMCAxIDEuOSAxLjlMOS43IDE1LjlsLTIuNS42LjYtMi41eiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjOUZDMkNFIiBzdHJva2Utd2lkdGg9IjEuMjUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjwvc3ZnPg==") 12 12, pointer;
    --cur-delete: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI0UyOTM4QSIgc3Ryb2tlLXdpZHRoPSIxLjciLz48cGF0aCBkPSJNOS4yIDkuMmw1LjYgNS42TTE0LjggOS4ybC01LjYgNS42IiBzdHJva2U9IiNFMjkzOEEiIHN0cm9rZS13aWR0aD0iMS43IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48L3N2Zz4=") 12 12, pointer;
  }
}

html.theme-dark,
:root[data-theme="dark"] {
  --canvas: #1B1A17;
  --surface: #242320;
  --ink: #ECE7DD;
  --muted: #A29B8F;
  --line: #3B382F;
  --green: #8FB39C;
  --green-soft: #26312A;
  --ochre: #D0A377;
  --ochre-soft: #33291E;
  --terracotta: #E2938A;
  --terracotta-soft: #3A2422;
  --sky: #9FC2CE;
  --sky-soft: #1F2C2F;
  --green-line: #6C8A78;
  --grid-line: rgba(130, 160, 210, .10);
  --paper-deep: #242320;

  --cur-expand: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzhGQjM5QyIgc3Ryb2tlLXdpZHRoPSIxLjciLz48L3N2Zz4=") 12 12, pointer;
  --cur-refresh: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBkPSJNNi4zIDkuOGE2IDYgMCAwIDEgMTAuNi0yLjYiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzhGQjM5QyIgc3Ryb2tlLXdpZHRoPSIxLjYiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjxwYXRoIGQ9Ik0xNy43IDE0LjJhNiA2IDAgMCAxLTEwLjYgMi42IiBmaWxsPSJub25lIiBzdHJva2U9IiM4RkIzOUMiIHN0cm9rZS13aWR0aD0iMS42IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48cGF0aCBkPSJNMTcuNiA0LjZ2NC4yaC00LjIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzhGQjM5QyIgc3Ryb2tlLXdpZHRoPSIxLjYiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgc3Ryb2tlLWxpbmVqb2luPSJyb3VuZCIvPjxwYXRoIGQ9Ik02LjQgMTkuNHYtNC4yaDQuMiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjOEZCMzlDIiBzdHJva2Utd2lkdGg9IjEuNiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PC9zdmc+") 12 12, pointer;
  --cur-add: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI0QwQTM3NyIgc3Ryb2tlLXdpZHRoPSIxLjciLz48cGF0aCBkPSJNMTIgOHY4TTggMTJoOCIgc3Ryb2tlPSIjRDBBMzc3IiBzdHJva2Utd2lkdGg9IjEuNyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+PC9zdmc+") 12 12, pointer;
  --cur-edit: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzlGQzJDRSIgc3Ryb2tlLXdpZHRoPSIxLjciLz48cGF0aCBkPSJNMTQuMSA3LjdhMS4zNSAxLjM1IDAgMCAxIDEuOSAxLjlMOS43IDE1LjlsLTIuNS42LjYtMi41eiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjOUZDMkNFIiBzdHJva2Utd2lkdGg9IjEuMjUiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPjwvc3ZnPg==") 12 12, pointer;
  --cur-delete: url("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48Y2lyY2xlIGN4PSIxMiIgY3k9IjEyIiByPSI4LjUiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI0UyOTM4QSIgc3Ryb2tlLXdpZHRoPSIxLjciLz48cGF0aCBkPSJNOS4yIDkuMmw1LjYgNS42TTE0LjggOS4ybC01LjYgNS42IiBzdHJva2U9IiNFMjkzOEEiIHN0cm9rZS13aWR0aD0iMS43IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48L3N2Zz4=") 12 12, pointer;
}

* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  min-width: 320px;
  margin: 0;
  background-color: var(--canvas);
  background-image:
    repeating-linear-gradient(0deg, var(--grid-line) 0 1px, transparent 1px 18px),
    repeating-linear-gradient(90deg, var(--grid-line) 0 1px, transparent 1px 18px);
  color: var(--ink);
  font-family: var(--sans);
  font-size: 16px;
  line-height: 1.7;
  transition: background-color .2s ease, color .2s ease;
}
button, input, textarea, select { font: inherit; color: inherit; }
button { border: 0; background: transparent; cursor: pointer; touch-action: manipulation; }
a { color: inherit; text-decoration: none; }
button:focus-visible, a:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible, summary:focus-visible {
  outline: 2px solid var(--green);
  outline-offset: 2px;
}
h1, h2, h3 { font-family: var(--serif); font-weight: 500; margin: 0; }
.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}

/* ---------- 版面骨架 ---------- */
.shell { display: flex; flex-direction: column; min-height: 100vh; }

.site-header {
  position: sticky;
  top: 0;
  z-index: 20;
  border-bottom: .5px solid var(--line);
  background: var(--canvas);
}
.header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  max-width: 1100px;
  min-height: 64px;
  margin: 0 auto;
  padding: 0 24px;
}
.brand { display: flex; align-items: center; gap: 10px; flex: 0 0 auto; }
.brand-mark {
  display: flex; align-items: center; justify-content: center;
  width: 30px; height: 30px; border-radius: 50%;
  border: .5px solid var(--line); background: var(--surface);
  color: var(--ink);
}
.brand-mark-icon { width: 17px; height: 17px; }
.brand-name { font-family: var(--serif); font-size: 15px; letter-spacing: .02em; }
.header-actions { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; justify-content: flex-end; min-width: 0; }
.primary-nav { display: flex; align-items: center; gap: 22px; row-gap: 8px; flex-wrap: wrap; justify-content: flex-end; position: relative; }
/* 會員頭像和深淺色切換鈕永遠釘在最右邊，不跟著分頁列一起捲動或換行。 */
.header-icons { display: flex; align-items: center; gap: 10px; flex: 0 0 auto; }
.nav-link {
  position: relative; display: inline-flex; align-items: center;
  min-height: 44px; padding: 10px 0;
  color: var(--muted); font-size: 12px; letter-spacing: .02em;
  list-style: none;
}
.nav-link::after {
  content: ""; position: absolute; left: 0; right: 0; bottom: 6px; height: 1px; background: transparent;
}
.nav-link:hover, .nav-link-active { color: var(--ink); }
.nav-link-active::after { background: var(--green); }
.more-menu { position: relative; padding-bottom: 12px; margin-bottom: -12px; }
.more-summary { cursor: pointer; }
.more-summary::after { content: " ▾"; font-size: 10px; }
.more-panel {
  position: absolute; top: 44px; right: 0; z-index: 6;
  display: flex; flex-direction: column; width: 180px; padding: 8px;
  border: .5px solid var(--line); border-radius: 14px;
  background: var(--surface); box-shadow: 0 6px 20px rgba(30, 28, 22, .1);
}
.more-link {
  display: block; min-height: 40px; padding: 9px 10px; border-radius: 8px;
  color: var(--ink); font-size: 12px;
}
.more-link:hover, .more-link-active { background: var(--green-soft); color: var(--green); }

/* ---------- 深淺色切換 ---------- */
.theme-toggle-button {
  display: flex; align-items: center; justify-content: center;
  width: 36px; height: 36px; border-radius: 50%; flex: 0 0 auto;
  border: .5px solid var(--line); background: var(--surface); color: var(--muted);
}
.theme-toggle-button:hover { color: var(--ink); background: var(--green-soft); }
.theme-toggle-icon { width: 17px; height: 17px; }

/* ---------- 帳號選單 ---------- */
.account-menu { position: relative; padding-bottom: 10px; margin-bottom: -10px; }
.account-avatar-button {
  position: relative;
  display: flex; align-items: center; justify-content: center;
  width: 36px; height: 36px; border-radius: 50%;
  border: .5px solid var(--line); background: var(--surface); color: var(--muted);
}
.account-avatar-button:hover, .account-avatar-active { color: var(--ink); background: var(--green-soft); }
.account-avatar-icon { width: 17px; height: 17px; }
.account-avatar-initial { font-family: var(--serif); font-size: 14px; color: var(--ink); }
.account-avatar-dot {
  position: absolute; top: -1px; right: -1px;
  width: 9px; height: 9px; border-radius: 50%;
  border: 1.5px solid var(--canvas); background: var(--ochre);
}
.account-panel {
  position: absolute; top: 46px; right: 0; z-index: 6;
  display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
  width: 260px; padding: 14px 16px;
  border: .5px solid var(--line); border-radius: 14px;
  background: var(--surface); box-shadow: 0 6px 20px rgba(30, 28, 22, .1);
  color: var(--muted); font-size: 13px; text-align: left;
}
.account-panel-label { margin: 0; font-family: var(--mono); font-size: 10px; letter-spacing: .1em; text-transform: uppercase; }
.account-panel strong, .account-panel > strong { color: var(--ink); font-weight: 500; }
.account-panel-email { word-break: break-all; }
.account-panel-note { margin: 0; font-size: 12px; }
.account-panel-warning { color: var(--terracotta); }
.account-panel-link {
  align-self: stretch; padding: 6px 0; color: var(--ink); font-size: 12px; text-decoration: underline; text-underline-offset: 2px;
}
.account-panel-button { align-self: stretch; justify-content: center; margin-top: 2px; }
.account-panel-tour-restart { margin-top: 2px; font-size: 12px; }
.account-panel-error { margin: 4px 0 0; color: var(--terracotta); }

.content { width: min(1100px, calc(100% - 48px)); margin: 0 auto; padding: 32px 0 96px; flex: 1; }

.page-head {
  display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap;
  gap: 20px; margin-bottom: 22px;
}
.page-kicker { margin: 0 0 8px; color: var(--muted); font-family: var(--mono); font-size: 10px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase; }
.page-head h1 { font-size: 27px; line-height: 1.35; letter-spacing: -.01em; text-wrap: balance; }
.page-description { max-width: 60ch; margin: 10px 0 0; color: var(--muted); font-size: 14px; }
.head-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; color: var(--muted); font-family: var(--mono); font-size: 11px; text-align: right; }
.head-meta strong { color: var(--ink); font-family: var(--sans); font-weight: 500; }

/* ---------- 版面容器 ---------- */
.dashboard {
  display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 20px;
  perspective: 1200px;
}
.dashboard.is-route-page { display: block; }
.dashboard.is-route-page > * { margin-top: 20px; }
.dashboard.is-route-page > *:first-child { margin-top: 0; }
.two-column, .lower-grid { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
.account-section-title { grid-column: 1 / -1; margin: 0; color: var(--quiet); font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.account-section-title:first-child { margin-top: 0; }
@media (max-width: 900px) {
  .dashboard { grid-template-columns: minmax(0, 1fr); }
  .dashboard [data-module-key], .two-column > *, .lower-grid > * { grid-column: 1 / -1 !important; }
  .two-column, .lower-grid { grid-template-columns: minmax(0, 1fr); }
}

.page-turn-enter-active, .page-turn-leave-active { transition: opacity .22s ease, transform .22s ease; }
.page-turn-enter-from { opacity: 0; transform: translateY(6px); }
.page-turn-leave-to { opacity: 0; transform: translateY(-4px); }

.route-outlet { display: none; }

/* ---------- 卡片 / 模組 ---------- */
.module, .ui-card {
  border: .5px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
  padding: 24px 26px;
}
[data-module-key] { transition: opacity .14s ease, outline-color .14s ease; }
.is-layout-editing [data-module-key] { cursor: grab; outline: 1px dashed transparent; outline-offset: 4px; }
.is-layout-editing [data-module-key]:hover { outline-color: var(--line); }
/* A drag started with the mouse down on a button/link/select/etc. never reaches the card's own
   dragstart — the control swallows the mousedown for its own default behavior first, so grabbing
   one of the module-head action buttons ("更新行情", "看交易紀錄", a news link, …) — a very natural
   place to start dragging a card from — silently did nothing: no reorder, no error, nothing.
   Disabling pointer events on interactive descendants while editing means a grab anywhere on the
   card, including on top of one of these, reliably starts the drag instead; none of them should be
   actionable mid-reorder anyway (refreshing quotes or navigating a news link while rearranging the
   dashboard makes no sense). */
.is-layout-editing [data-module-key] a,
.is-layout-editing [data-module-key] button,
.is-layout-editing [data-module-key] select,
.is-layout-editing [data-module-key] input,
.is-layout-editing [data-module-key] textarea,
.is-layout-editing [data-module-key] summary,
.is-layout-editing [data-module-key] img {
  pointer-events: none;
}
.module-dragging { opacity: .4; cursor: grabbing; }
.module-drop-target { outline: 2px dashed var(--green) !important; outline-offset: 4px; }
.is-layout-editing [data-module-key] { position: relative; }
.is-layout-editing [data-module-key]::before {
  content: "⠿";
  position: absolute; top: -10px; left: -10px;
  display: flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; border-radius: 50%;
  border: .5px solid var(--line); background: var(--surface); color: var(--muted);
  font-size: 13px; box-shadow: 0 1px 3px rgba(0, 0, 0, .12);
}

.module-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 14px; }
.module-title { display: flex; align-items: baseline; gap: 12px; }
.module-title .number { color: var(--muted); font-family: var(--mono); font-size: 10px; font-weight: 600; letter-spacing: .1em; }
.module-title .label { margin: 0 0 4px; color: var(--muted); font-family: var(--mono); font-size: 10px; font-weight: 600; letter-spacing: .1em; }
.module-title h2 { font-size: 18px; }
.summary-actions, .portfolio-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }

/* ---------- 按鈕 / 徽章 ---------- */
.portfolio-button, .ui-button {
  display: inline-flex; align-items: center; justify-content: center;
  min-height: 40px; padding: 8px 14px;
  border: .5px solid var(--line); border-radius: var(--radius);
  background: var(--surface); color: var(--green); font-size: 12px; white-space: nowrap;
  transition: border-color .14s ease, background .14s ease, color .14s ease;
}
.portfolio-button:hover, .ui-button:hover { border-color: var(--green); }
.portfolio-button:disabled, .ui-button:disabled { opacity: .5; cursor: not-allowed; }
.ui-button-default { background: var(--green); border-color: var(--green); color: var(--surface); }
.ui-button-default:hover { background: var(--green); opacity: .9; }
.ui-button-ghost { border-color: transparent; background: transparent; }
.ui-button-sm { min-height: 36px; padding: 6px 12px; font-size: 11px; }
.layout-edit-button[aria-pressed="true"] { border-color: var(--green); color: var(--ink); background: var(--green-soft); }

/* ---------- 情境鼠標：一般瀏覽維持系統原生箭頭，只有下列動作換成對應圖示 ---------- */
.cur-expand { cursor: var(--cur-expand); }
.cur-refresh { cursor: var(--cur-refresh); }
.cur-add { cursor: var(--cur-add); }
.cur-edit { cursor: var(--cur-edit); }
.cur-delete { cursor: var(--cur-delete); }
.holding-clickable,
.allocation-detail-link,
.back-link,
.text-link,
.summary-details summary {
  cursor: var(--cur-expand);
}
.journal-edit-button, .transaction-edit-button { cursor: var(--cur-edit); }
.journal-delete-button, .transaction-delete-button { cursor: var(--cur-delete); }
.trade-submit, .journal-submit { cursor: var(--cur-add); }

.ui-badge {
  display: inline-flex; align-items: center; min-height: 24px; padding: 3px 10px;
  border: .5px solid var(--line); border-radius: 999px;
  color: var(--muted); font-family: var(--mono); font-size: 10px; letter-spacing: .04em;
}
.ui-badge-warm { border-color: var(--ochre); color: var(--ochre); background: var(--ochre-soft); }
.ui-badge-outline { background: transparent; }
.tag {
  display: inline-flex; align-items: center; min-height: 24px; padding: 3px 10px;
  border: .5px solid var(--line); border-radius: 999px;
  color: var(--muted); font-family: var(--mono); font-size: 10px;
}

/* ---------- 文字狀態 ---------- */
.footnote { margin: 14px 0 0; color: var(--muted); font-size: 11px; line-height: 1.7; }
.data-status { margin: 10px 0; color: var(--muted); font-size: 13px; }
.data-warning { margin: 10px 0; padding: 10px 14px; border-left: 2px solid var(--terracotta); background: var(--terracotta-soft); color: var(--ink); font-size: 12px; border-radius: var(--radius); }
.holding-warning { color: var(--terracotta); }
.form-message { margin: 10px 0; padding: 10px 14px; border-radius: var(--radius); font-size: 12px; }
.form-message-error { border-left: 2px solid var(--terracotta); background: var(--terracotta-soft); color: var(--ink); }
.form-message-success { border-left: 2px solid var(--green); background: var(--green-soft); color: var(--ink); }
.good { color: var(--green); }

.back-link, .text-link, .allocation-detail-link {
  display: inline-flex; align-items: center; min-height: 36px;
  color: var(--green); font-size: 12px;
}
.back-link:hover, .text-link:hover, .allocation-detail-link:hover { text-decoration: underline; text-underline-offset: 4px; }
.section-block { margin-top: 24px; }
.section-label { margin: 0 0 10px; color: var(--muted); font-family: var(--mono); font-size: 10px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase; }
.page-intro-meta { margin: 4px 0 0; color: var(--muted); font-family: var(--mono); font-size: 10px; }
.positive { color: var(--terracotta); }
.negative { color: var(--green); }

/* ---------- AI 今日整理 ---------- */
.summary-lead { margin: 0 0 10px; font-family: var(--serif); font-size: 18px; line-height: 1.6; }
.summary-note { margin: 0; color: var(--muted); font-size: 12px; }
.summary-warning { color: var(--ochre); }
.summary-details { margin-top: 14px; padding-top: 14px; border-top: .5px solid var(--line); font-size: 13px; color: var(--muted); }
.summary-details summary { cursor: var(--cur-expand); color: var(--green); font-size: 12px; }
.summary-details ul { margin: 10px 0 0; padding-left: 18px; }
.summary-paragraphs p { margin: 8px 0 0; }
.summary-meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 12px; margin-top: 18px; padding-top: 16px; border-top: .5px solid var(--line); }
.meta-cell span { display: block; margin-bottom: 3px; color: var(--muted); font-family: var(--mono); font-size: 9px; letter-spacing: .08em; text-transform: uppercase; }
.meta-cell strong { font-size: 12px; font-weight: 500; }

/* ---------- 我的投資 ---------- */
.currency-setting { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); font-size: 11px; }
.currency-setting select { padding: 6px 8px; border: .5px solid var(--line); border-radius: var(--radius); background: var(--canvas); }
.portfolio-rate { display: flex; flex-wrap: wrap; gap: 14px; margin-bottom: 12px; color: var(--muted); font-family: var(--mono); font-size: 11px; }
.portfolio-rate-warning { color: var(--ochre); }
.metric-row { margin-bottom: 18px; }
.metric-label { margin: 0 0 4px; color: var(--muted); font-size: 11px; }
.metric {
  margin: 0; font-family: var(--mono); font-size: 32px; font-weight: 450;
  letter-spacing: -.02em; font-variant-numeric: tabular-nums;
}
.allocation-pie-svg { display: block; width: 100%; max-width: 220px; height: auto; margin: 4px auto 16px; }
.allocation-pie-link:focus-visible .allocation-pie-segment { outline: 2px solid var(--green); }
.allocation-pie-segment { transition: opacity .14s ease; }
.allocation-pie-link:hover .allocation-pie-segment { opacity: .8; }
.allocation-note { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; margin-bottom: 14px; color: var(--muted); font-size: 11px; }
.allocation-note span { display: inline-flex; align-items: center; gap: 6px; }
.allocation-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; }
.allocation-cash-dot { background: var(--ochre); }

.portfolio-details { overflow: hidden; border-top: .5px solid var(--line); margin-top: 4px; }
.holdings, .portfolio-details { display: block; }
.holding {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 20px;
  width: 100%; padding: 16px 4px; border-top: .5px solid var(--line);
  background: transparent; text-align: left; font: inherit; color: inherit; text-decoration: none;
}
.holding:first-child, .portfolio-details > .holdings > .holding:first-child { border-top: 0; }
.holding-clickable { transition: background .14s ease; cursor: var(--cur-expand); }
.holding-clickable:hover { background: var(--green-soft); }
.holding > div:first-child { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.holding strong { font-size: 13px; font-weight: 600; }
.holding > div:first-child span { color: var(--muted); font-size: 11px; }
.holding-value { flex: 0 0 auto; display: flex; flex-direction: column; align-items: flex-end; gap: 3px; text-align: right; }
.holding-value strong { font-family: var(--mono); font-size: 13px; font-weight: 500; }
.holding-value span { color: var(--muted); font-family: var(--mono); font-size: 10px; }
.cash-detail { cursor: default; }
.portfolio-empty-copy, .transaction-empty-copy { margin: 16px 4px; color: var(--muted); font-size: 13px; }

/* ---------- 表單共用（交易／現金股利／起始資產／需要留意） ---------- */
.trade-form, .cash-dividend-form, .initial-portfolio-form {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 14px;
  margin: 18px 0; padding: 20px; border: .5px solid var(--line); border-radius: var(--radius); background: var(--canvas);
}
.trade-field { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--muted); }
.trade-field input, .trade-field select, .trade-field textarea {
  padding: 9px 10px; border: .5px solid var(--line); border-radius: var(--radius);
  background: var(--surface); color: var(--ink); font-size: 13px;
}
.trade-form-note { grid-column: 1 / -1; margin: 0; color: var(--muted); font-size: 11px; }
.trade-form-actions, .note-form-actions { grid-column: 1 / -1; display: flex; gap: 10px; }
.trade-submit, .journal-submit {
  min-height: 40px; padding: 8px 16px; border: .5px solid var(--green); border-radius: var(--radius);
  background: var(--green); color: var(--surface); font-size: 12px;
}
.trade-submit:disabled, .journal-submit:disabled { opacity: .5; }
.journal-cancel-button, .transaction-edit-button {
  min-height: 40px; padding: 8px 14px; border: .5px solid var(--line); border-radius: var(--radius);
  background: var(--surface); color: var(--green); font-size: 12px;
}
.transaction-delete-button {
  min-height: 36px; padding: 6px 12px; border: .5px solid var(--terracotta); border-radius: var(--radius);
  background: transparent; color: var(--terracotta); font-size: 11px;
}
.initial-holdings-head { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; }
.initial-holding-row { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)) auto; gap: 10px; align-items: end; }
.initial-cash-fields { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 14px; }

.initial-portfolio-summary {
  display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
  margin: 16px 0; padding: 14px 16px; border: .5px solid var(--line); border-radius: var(--radius); background: var(--green-soft);
  font-size: 12px; color: var(--muted);
}
.initial-portfolio-summary strong { display: block; color: var(--ink); font-size: 13px; font-weight: 500; }

/* ---------- 交易紀錄 / 現金股利列表 ---------- */
.transaction-list, .cash-dividend-list { margin-top: 4px; }
.transaction-filter { display: flex; gap: 8px; margin-bottom: 16px; }
.transaction-filter button {
  min-height: 36px; padding: 6px 12px; border: .5px solid var(--line); border-radius: 999px;
  color: var(--muted); font-size: 11px;
}
.transaction-filter-active { border-color: var(--green); color: var(--ink); background: var(--green-soft); }
.transaction-row { padding: 14px 4px; border-top: .5px solid var(--line); }
.transaction-row:first-child { border-top: 0; }
.transaction-row-voided { opacity: .55; }
.transaction-copy { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: baseline; font-size: 12px; }
.transaction-status { color: var(--muted); font-family: var(--mono); font-size: 10px; }
.transaction-actions { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
.transaction-danger-zone { color: var(--muted); font-family: var(--mono); font-size: 9px; letter-spacing: .06em; text-transform: uppercase; }
.transaction-history { margin-top: 10px; font-size: 11px; color: var(--muted); }
.transaction-history-list { margin: 6px 0 0; padding-left: 16px; }
.transaction-history-item { margin-top: 4px; }

.cash-dividend-module { margin-top: 26px; padding-top: 22px; border-top: .5px solid var(--line); }
.cash-dividend-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 8px; }
.cash-dividend-head h3 { font-size: 15px; }
.cash-dividend-head p { margin: 4px 0 0; color: var(--muted); font-size: 12px; }

/* ---------- 投資筆記 ---------- */
.journal-intro { margin: 0 0 16px; color: var(--muted); font-size: 13px; }
.journal-form { display: grid; grid-template-columns: 140px 1fr; gap: 14px; margin-bottom: 20px; padding: 18px; border: .5px solid var(--line); border-radius: var(--radius); background: var(--canvas); }
.journal-field { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--muted); }
.journal-field input, .journal-field select, .journal-field textarea { padding: 9px 10px; border: .5px solid var(--line); border-radius: var(--radius); background: var(--surface); color: var(--ink); resize: vertical; }
.journal-target-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.journal-target-help { grid-column: 1 / -1; margin: 0; color: var(--muted); font-size: 11px; line-height: 1.6; }
.journal-content-field { grid-column: 1 / -1; }
.journal-list { display: flex; flex-direction: column; }
.journal-entry { padding: 18px 0; border-top: .5px solid var(--line); }
.journal-entry:first-child { border-top: 0; }
.journal-entry-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; color: var(--muted); font-family: var(--mono); font-size: 10px; margin-bottom: 8px; }
.journal-entry > p { margin: 0; font-family: var(--serif); font-size: 14px; line-height: 1.9; }
.journal-ai-summary { margin-top: 12px; padding: 12px 14px; border-left: 2px solid var(--green); background: var(--green-soft); border-radius: var(--radius); }
.journal-ai-summary span { display: block; margin-bottom: 4px; color: var(--muted); font-family: var(--mono); font-size: 9px; letter-spacing: .08em; text-transform: uppercase; }
.journal-ai-summary p { margin: 0; font-size: 12px; }
.journal-entry-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: 12px; }
.journal-entry-tools { display: flex; gap: 8px; }
.journal-edit-button { min-height: 36px; padding: 6px 12px; border: .5px solid var(--line); border-radius: var(--radius); color: var(--green); font-size: 11px; }
.journal-danger-zone { display: flex; align-items: center; gap: 8px; color: var(--muted); font-family: var(--mono); font-size: 9px; letter-spacing: .06em; text-transform: uppercase; }
.journal-delete-button { min-height: 36px; padding: 6px 12px; border: .5px solid var(--terracotta); border-radius: var(--radius); color: var(--terracotta); font-size: 11px; }

/* ---------- 版面編輯（調整版面） ---------- */
.has-dragging [data-module-key]:not(.module-dragging) { cursor: grab; }

/* ---------- 動畫友善 ---------- */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { scroll-behavior: auto !important; transition: none !important; animation: none !important; }
}

/* ---------- footer ---------- */
.footer { display: flex; flex-direction: column; gap: 4px; margin-top: 48px; padding-top: 20px; border-top: .5px solid var(--line); color: var(--muted); font-size: 10px; }

/* ---------- RWD ---------- */
@media (max-width: 720px) {
  .header-inner { flex-direction: column; align-items: flex-start; gap: 8px; padding-top: 12px; padding-bottom: 8px; }
  .header-actions { width: 100%; flex-wrap: nowrap; justify-content: space-between; }
  /* 分頁塞不下一整排時改成橫向捲動（手指可以直接拖著滑），而不是換行擠成兩排；
     會員頭像和深淺色切換鈕在 .header-icons 裡，不屬於這個捲動區，所以位置不會被拖動影響。 */
  .primary-nav {
    justify-content: flex-start; flex: 1 1 auto; min-width: 0;
    flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch;
    scrollbar-width: none; -ms-overflow-style: none;
  }
  .primary-nav::-webkit-scrollbar { display: none; }
  .nav-link { flex: 0 0 auto; white-space: nowrap; }
  .more-menu { position: static; flex: 0 0 auto; }
  .more-panel { left: auto; right: 0; }
  .account-panel { right: 0; }
  .content { width: min(100% - 32px, 700px); padding-top: 24px; }
  .page-head { flex-direction: column; }
  .head-meta { align-items: flex-start; text-align: left; }
  .module, .ui-card { padding: 18px; }
  .metric { font-size: 26px; }
  .holding { flex-direction: column; align-items: flex-start; gap: 8px; }
  .holding-value { align-items: flex-start; text-align: left; }
  .journal-form { grid-template-columns: 1fr; }
  .journal-target-fields { grid-template-columns: 1fr; }
}
</style>
