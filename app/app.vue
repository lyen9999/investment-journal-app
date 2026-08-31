<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, shallowRef } from 'vue'
import type { User } from '@supabase/supabase-js'
import GoalForm from './components/goals/GoalForm.vue'
import GoalList from './components/goals/GoalList.vue'
import NewsDigest from './components/NewsDigest.vue'
import AssetSnapshotChart from './components/snapshots/AssetSnapshotChart.vue'
import InitialPortfolioForm from './components/transactions/InitialPortfolioForm.vue'
import TradeForm from './components/transactions/TradeForm.vue'
import TransactionList from './components/transactions/TransactionList.vue'
import WatchConditionForm from './components/watch-conditions/WatchConditionForm.vue'
import WatchConditionList from './components/watch-conditions/WatchConditionList.vue'
import {
  calculatePortfolioSummary,
  emptyPortfolio,
  holdingKey,
  parsePortfolioState,
  replayTrades,
  tradeFromDraft,
} from './utils/portfolio'
import { useInvestmentSupabase } from './utils/supabase'
import { normalizeGoalDraft, parseGoalRow } from './utils/goals'
import { parseAssetSnapshotRow } from './utils/asset-snapshots'
import { selectQuoteSources } from './utils/market-sources'
import {
  evaluateWatchCondition,
  normalizeWatchConditionDraft,
  parseWatchConditionRow,
  toWatchConditionInsertFields,
} from './utils/watch-conditions'
import type {
  Currency,
  Market,
  PortfolioState,
  Trade,
  TradeDraft,
  TransactionRecord,
} from './utils/portfolio'
import type { Goal, GoalDraft } from './utils/goals'
import type { AssetSnapshot } from './utils/asset-snapshots'
import type { WatchCondition, WatchConditionDraft } from './utils/watch-conditions'

interface JournalEntry {
  id: string
  entryDate: string
  content: string
  createdAt: string
  updatedAt: string
}

interface TodayConclusion {
  conclusion: string
  details: string[]
  generatedAt: string
}

interface NewsArticle {
  source: string
  title: string
  description: string
  url: string
  publishedAt: string
  translatedTitle?: string
}

interface NewsSummary {
  conclusion: string
  highlights: string[]
  disclaimer: string
  translatedTitles: string[]
  generatedAt: string
}

const watchConditionSelect = 'id, market, symbol, target_type, condition_type, threshold, enabled, evaluation_state, lifecycle_state, last_value, last_data_date, triggered_at, ended_at, viewed_at, created_at, updated_at'

useHead({
  title: '今日一覽｜投資日誌',
  meta: [
    {
      name: 'description',
      content: '用日常、親切、看得懂的方式，記下自己的投資狀態。',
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
    enabled: true,
    evaluationState: 'attention',
    lifecycleState: 'active',
    lastValue: 982,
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
    enabled: true,
    evaluationState: 'normal',
    lifecycleState: 'active',
    lastValue: 147.6,
    lastDataDate: '2026-08-17',
    triggeredAt: null,
    endedAt: null,
    viewedAt: null,
    createdAt: '2026-08-17T08:00:00.000Z',
    updatedAt: '2026-08-17T08:00:00.000Z',
  },
]

const defaultTodayConclusion: TodayConclusion = {
  conclusion: '登入後，這裡會根據你的投資資料整理今天的結論。',
  details: [
    '結論只整理目前已載入的投資組合與行情資料。',
    '這裡不提供買賣建議，也不替你做決定。',
  ],
  generatedAt: '',
}

const defaultNewsSummary: NewsSummary = {
  conclusion: '登入後，這裡會整理和你目前持股相關的新聞。',
  highlights: [],
  disclaimer: '新聞摘要只協助你快速了解背景，不代表買賣建議。',
  translatedTitles: [],
  generatedAt: '',
}

const supabase = useInvestmentSupabase()
const currentUser = shallowRef<User | null>(null)
const portfolioId = shallowRef<string | null>(null)
const authLoading = shallowRef(true)
const authError = shallowRef('')
const dataLoading = shallowRef(false)
const quoteLoading = shallowRef(false)
const quoteError = shallowRef('')
const quoteUpdatedAt = shallowRef('')
const quoteSources = shallowRef<Record<string, string>>({})
const savingTrade = shallowRef(false)
const settingInitialPortfolio = shallowRef(false)
const isPreviewPortfolio = shallowRef(true)
const portfolio = shallowRef<PortfolioState>(demoPortfolio)
const initialPortfolio = shallowRef<PortfolioState | null>(null)
const marketPrices = shallowRef<Record<string, number>>({ ...demoPrices })
const transactions = shallowRef<TransactionRecord[]>([])
const showTradeForm = shallowRef(false)
const editingTransactionId = shallowRef<string | null>(null)
const deletingTransactionId = shallowRef<string | null>(null)
const tradeError = shallowRef('')
const tradeSuccess = shallowRef('')
const journalEntries = shallowRef<JournalEntry[]>([])
const journalLoading = shallowRef(false)
const journalSaving = shallowRef(false)
const journalError = shallowRef('')
const journalSuccess = shallowRef('')
const editingJournalId = shallowRef<string | null>(null)
const deletingJournalId = shallowRef<string | null>(null)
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
const newsArticles = shallowRef<NewsArticle[]>([])
const newsSummary = shallowRef<NewsSummary>({ ...defaultNewsSummary })
const newsLoading = shallowRef(false)
const newsError = shallowRef('')
const newsFetchedAt = shallowRef('')
const assetSnapshots = shallowRef<AssetSnapshot[]>([])
const snapshotLoading = shallowRef(false)
const snapshotError = shallowRef('')
const journalForm = reactive({
  entryDate: '',
  content: '',
})

const portfolioSummary = computed(() =>
  calculatePortfolioSummary(portfolio.value, {
    displayCurrency: 'TWD',
    prices: marketPrices.value,
    usdToTwd: 31.6,
  }),
)

const quoteSourceLabel = computed(() => {
  const sources = [...new Set(Object.values(quoteSources.value))]
  return sources.length > 0 ? sources.join('、') : '多來源行情'
})

const transactionCountLabel = computed(() =>
  transactions.value.length > 0 ? `${transactions.value.length} 筆` : '尚未建立',
)

const editingTransaction = computed(() =>
  transactions.value.find((transaction) => transaction.id === editingTransactionId.value) ?? null,
)

const goalCountLabel = computed(() =>
  goals.value.length > 0 ? `${goals.value.length} 個` : '尚未建立',
)

const watchCountLabel = computed(() =>
  watchConditions.value.length > 0 ? `${watchConditions.value.length} 筆` : '尚未建立',
)

const editingGoal = computed(() =>
  goals.value.find((goal) => goal.id === editingGoalId.value) ?? null,
)

const formatMoney = (value: number, currency: Currency): string =>
  `${currency === 'TWD' ? 'NT$' : 'US$'} ${Math.round(value).toLocaleString('en-US')}`

const formatSignedMoney = (value: number, currency: Currency): string =>
  `${value >= 0 ? '+' : '−'}${formatMoney(Math.abs(value), currency)}`

const formatPercent = (value: number | null): string =>
  value === null ? '—' : `${(value * 100).toFixed(1)}%`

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

function holdingDetailId(market: Market, symbol: string): string {
  return `holding-detail-${holdingKey(market, symbol).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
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

  for (const [index, holding] of portfolioSummary.value.holdings.entries()) {
    const end = start + holding.allocation * 100
    const key = holdingKey(holding.market, holding.symbol)
    if (end > start) {
      segments.push({
        key,
        label: `${holdingNames[key] ?? holding.symbol} ${holding.symbol}`,
        href: `#${holdingDetailId(holding.market, holding.symbol)}`,
        color: allocationColor(index),
        path: pieSlicePath(start / 100, end / 100),
      })
    }
    start = end
  }

  const cashEnd = start + (portfolioSummary.value.cashAllocation ?? 0) * 100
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

async function evaluateWatchConditions(
  prices: Record<string, number>,
  dataDates: Record<string, string>,
  evaluatedAt: string,
): Promise<void> {
  if (!supabase || !currentUser.value || watchConditions.value.length === 0) return

  const triggeredSymbols: string[] = []
  watchError.value = ''

  try {
    for (const condition of watchConditions.value) {
      if (!condition.enabled) continue

      const key = holdingKey(condition.market, condition.symbol)
      const value = prices[key]
      const dataDate = dataDates[key]
      if (value === undefined || dataDate === undefined) continue

      const evaluation = evaluateWatchCondition(condition, {
        value,
        dataDate,
        evaluatedAt,
      })
      if (evaluation.next === condition) continue

      const { data, error } = await supabase
        .from('watch_conditions')
        .update({
          evaluation_state: evaluation.next.evaluationState,
          lifecycle_state: evaluation.next.lifecycleState,
          last_value: evaluation.next.lastValue,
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
        ? `${triggeredSymbols[0]} 的價格條件已觸發，請查看「需要留意」。`
        : `${triggeredSymbols.length} 個價格條件已觸發，請查看「需要留意」。`
    }
  } catch (error) {
    watchError.value = error instanceof Error ? error.message : '需要留意的條件無法更新'
  }
}

function resetPreviewState(): void {
  portfolioId.value = null
  isPreviewPortfolio.value = true
  portfolio.value = demoPortfolio
  initialPortfolio.value = null
  marketPrices.value = { ...demoPrices }
  transactions.value = []
  editingTransactionId.value = null
  deletingTransactionId.value = null
  quoteLoading.value = false
  quoteError.value = ''
  quoteUpdatedAt.value = ''
  quoteSources.value = {}
  journalEntries.value = []
  journalError.value = ''
  journalSuccess.value = ''
  editingJournalId.value = null
  deletingJournalId.value = null
  journalForm.entryDate = todayInTaipei()
  journalForm.content = ''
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
  newsArticles.value = []
  newsSummary.value = { ...defaultNewsSummary }
  newsError.value = ''
  newsFetchedAt.value = ''
  assetSnapshots.value = []
  snapshotLoading.value = false
  snapshotError.value = ''
}

const newsTermsByHolding: Record<string, string[]> = {
  'TW:0050': ['0050', '元大台灣50', '台灣50'],
  'TW:2330': ['2330', '台積電', 'TSMC'],
  'US:VOO': ['VOO', 'Vanguard S&P 500', 'S&P 500'],
}

function quoteNewsTerm(value: string): string {
  const safeValue = value.replace(/["\\]/g, ' ').trim().slice(0, 40)
  return safeValue ? `"${safeValue}"` : ''
}

function newsQueryForPortfolio(state: PortfolioState): string {
  const groups = [...new Map(
    state.holdings.slice(0, 8).map((holding) => {
      const key = holdingKey(holding.market, holding.symbol)
      const terms = newsTermsByHolding[key] ?? [holding.symbol]
      return [key, terms.map(quoteNewsTerm).filter(Boolean)] as const
    }),
  ).values()]
    .filter((terms) => terms.length > 0)
    .map((terms) => `(${terms.join(' OR ')})`)

  return groups.length > 0 ? groups.join(' OR ') : '"台股" OR "美股" OR "ETF"'
}

async function loadMarketPrices(state: PortfolioState): Promise<void> {
  quoteError.value = ''
  quoteUpdatedAt.value = ''
  quoteSources.value = {}

  const symbolKeys = [...new Set([
    ...state.holdings.map((holding) => holdingKey(holding.market, holding.symbol)),
    ...watchConditions.value.map((condition) => holdingKey(condition.market, condition.symbol)),
  ])].slice(0, 20)
  const holdingKeys = state.holdings.map((holding) => holdingKey(holding.market, holding.symbol))

  if (symbolKeys.length === 0) {
    marketPrices.value = pricesForPortfolio(state)
    return
  }

  quoteLoading.value = true

  try {
    const symbols = symbolKeys.join(',')
    const data = await $fetch<{
      prices: Record<string, number>
      dataDates: Record<string, string>
      sources: Record<string, string>
      failed: string[]
      fetchedAt: string
    }>('/api/quotes', { query: { symbols } })

    const fallbackPrices = {
      ...pricesForPortfolio(state),
      ...marketPrices.value,
    }
    marketPrices.value = {
      ...fallbackPrices,
      ...data.prices,
    }
    quoteSources.value = selectQuoteSources(data.sources, holdingKeys)
    quoteUpdatedAt.value = data.fetchedAt
    if (data.failed.length > 0) {
      quoteError.value = '部分標的的最新價格暫時無法更新，畫面先使用最後可用價格。'
    }
    await evaluateWatchConditions(data.prices, data.dataDates, data.fetchedAt)
  } catch {
    marketPrices.value = {
      ...pricesForPortfolio(state),
      ...marketPrices.value,
    }
    quoteError.value = '最新價格暫時無法更新，畫面先使用最後可用價格。'
  } finally {
    quoteLoading.value = false
  }
}

async function loadJournalEntries(userId: string): Promise<void> {
  if (!supabase) return

  journalLoading.value = true
  journalError.value = ''

  try {
    const { data, error } = await supabase
      .from('journal_entries')
      .select('id, entry_date, content, created_at, updated_at')
      .eq('user_id', userId)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })

    if (error) throw error

    journalEntries.value = (data ?? []).map((entry) => ({
      id: entry.id,
      entryDate: entry.entry_date,
      content: entry.content,
      createdAt: entry.created_at,
      updatedAt: entry.updated_at,
    }))
  } catch (error) {
    journalError.value = error instanceof Error ? error.message : '無法讀取投資筆記'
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
    goalError.value = error instanceof Error ? error.message : '無法讀取生活目標'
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
    watchError.value = error instanceof Error ? error.message : '無法讀取需要留意的條件'
  } finally {
    watchLoading.value = false
  }
}

async function loadTodayConclusion(): Promise<void> {
  if (!currentUser.value) return

  todayConclusionLoading.value = true
  todayConclusionError.value = ''

  try {
    const data = await $fetch<TodayConclusion>('/api/ai/today-conclusion', {
      method: 'POST',
      body: {
        summary: {
          ...portfolioSummary.value,
          quoteUpdatedAt: quoteUpdatedAt.value,
        },
      },
    })
    todayConclusion.value = data
  } catch {
    todayConclusionError.value = 'AI 今日結論目前無法生成，先顯示資料狀態。'
  } finally {
    todayConclusionLoading.value = false
  }
}

async function loadNewsSummary(): Promise<void> {
  newsLoading.value = true
  newsError.value = ''

  try {
    const feed = await $fetch<{
      articles: NewsArticle[]
      fetchedAt: string
    }>('/api/news', {
      query: { q: newsQueryForPortfolio(portfolio.value) },
    })
    newsArticles.value = feed.articles
    newsFetchedAt.value = feed.fetchedAt

    if (feed.articles.length === 0) {
      newsSummary.value = { ...defaultNewsSummary }
      return
    }

    const summary = await $fetch<NewsSummary>('/api/ai/news-summary', {
      method: 'POST',
      body: { articles: feed.articles },
    })
    newsSummary.value = summary
    newsArticles.value = feed.articles.map((article, index) => ({
      ...article,
      translatedTitle: summary.translatedTitles[index] || article.title,
    }))
  } catch {
    newsError.value = '新聞來源或 AI 摘要目前無法更新，請確認 NewsAPI 與 Gemini API 金鑰後再試。'
  } finally {
    newsLoading.value = false
  }
}

async function loadAssetSnapshots(userId: string): Promise<void> {
  if (!supabase) return

  snapshotLoading.value = true
  snapshotError.value = ''

  try {
    const { data, error } = await supabase
      .from('daily_asset_snapshots')
      .select('id, snapshot_date, total_value, total_unrealized_pnl, stock_value, cash_value, source, created_at')
      .eq('user_id', userId)
      .order('snapshot_date', { ascending: false })
      .limit(30)

    if (error) throw error
    assetSnapshots.value = (data ?? []).map(parseAssetSnapshotRow)
  } catch (error) {
    snapshotError.value = error instanceof Error ? error.message : '無法讀取每日資產快照'
  } finally {
    snapshotLoading.value = false
  }
}

async function captureDailyAssetSnapshot(): Promise<void> {
  if (!supabase || !currentUser.value || isPreviewPortfolio.value || !portfolioId.value) return
  if (quoteError.value) {
    snapshotError.value = '行情更新不完整，今天暫不建立資產快照。'
    return
  }

  const summary = portfolioSummary.value
  const round = (value: number) => Math.round(value * 100) / 100
  const { error } = await supabase
    .from('daily_asset_snapshots')
    .insert({
      user_id: currentUser.value.id,
      snapshot_date: todayInTaipei(),
      total_value: round(summary.totalValue),
      total_unrealized_pnl: round(summary.totalUnrealizedPnl),
      stock_value: round(summary.stockValue),
      cash_value: round(summary.cashValue),
      source: `${quoteSourceLabel.value}＋投資組合計算`,
    })

  if (error && error.code !== '23505') throw error
}

async function refreshDailyAssetSnapshots(userId: string): Promise<void> {
  try {
    await captureDailyAssetSnapshot()
  } catch (error) {
    snapshotError.value = error instanceof Error ? error.message : '今日資產快照無法保存'
  }
  const captureError = snapshotError.value
  await loadAssetSnapshots(userId)
  if (captureError) snapshotError.value = captureError
}

async function loadCloudPortfolio(userId: string): Promise<void> {
  if (!supabase) return

  dataLoading.value = true
  authError.value = ''

  try {
    const { data: cloudPortfolio, error: portfolioError } = await supabase
      .from('portfolios')
      .select('id, state, initial_state')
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
      initialPortfolio.value = cloudPortfolio.initial_state
        ? parsePortfolioState(cloudPortfolio.initial_state)
        : null
      marketPrices.value = pricesForPortfolio(loadedPortfolio)

      const { data: cloudTrades, error: tradesError } = await supabase
        .from('trades')
        .select('id, side, market, symbol, quantity, price, currency, occurred_at, created_at')
        .eq('portfolio_id', cloudPortfolio.id)
        .order('occurred_at', { ascending: false })

      if (tradesError) throw tradesError

      transactions.value = (cloudTrades ?? []).map((trade) => ({
        id: trade.id,
        side: trade.side,
        market: trade.market,
        symbol: trade.symbol,
        quantity: Number(trade.quantity),
        price: Number(trade.price),
        currency: trade.currency,
        occurredAt: trade.occurred_at,
        createdAt: trade.created_at,
      }))

    }

    await loadGoals(userId)
    await loadWatchConditions(userId)
    await loadMarketPrices(portfolio.value)
    await refreshDailyAssetSnapshots(userId)
    await loadJournalEntries(userId)
    await loadTodayConclusion()
    await loadNewsSummary()
  } catch (error) {
    authError.value = error instanceof Error ? error.message : '無法讀取 Supabase 資料'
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
    goalError.value = '請先使用 Google 登入，才能保存生活目標'
    return
  }

  let normalized: GoalDraft
  try {
    normalized = normalizeGoalDraft(draft)
  } catch (error) {
    goalError.value = error instanceof Error ? error.message : '請檢查生活目標資料'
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
    goalSuccess.value = wasEditing ? '生活目標已更新' : '生活目標已保存'
  } catch (error) {
    goalError.value = error instanceof Error ? error.message : '生活目標無法保存或更新'
  } finally {
    goalSaving.value = false
  }
}

async function deleteGoal(goal: Goal): Promise<void> {
  if (!supabase || !currentUser.value) {
    goalError.value = '請先使用 Google 登入'
    return
  }
  if (!window.confirm(`確定要刪除「${goal.name}」嗎？刪除後無法復原。`)) return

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
    goalSuccess.value = '生活目標已刪除'
  } catch (error) {
    goalError.value = error instanceof Error ? error.message : '生活目標無法刪除'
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

async function saveWatchCondition(draft: WatchConditionDraft): Promise<void> {
  watchError.value = ''
  watchSuccess.value = ''

  if (!supabase || !currentUser.value) {
    watchError.value = '請先使用 Google 登入，才能保存需要留意的條件'
    return
  }

  let normalized: WatchConditionDraft
  try {
    normalized = normalizeWatchConditionDraft(draft)
  } catch (error) {
    watchError.value = error instanceof Error ? error.message : '請檢查需要留意的條件'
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
    watchSuccess.value = '需要留意的條件已保存'
    void loadMarketPrices(portfolio.value)
  } catch (error) {
    watchError.value = error instanceof Error ? error.message : '需要留意的條件無法保存'
  } finally {
    watchSaving.value = false
  }
}

async function markWatchConditionViewed(condition: WatchCondition): Promise<void> {
  if (!supabase || !currentUser.value) {
    watchError.value = '請先使用 Google 登入'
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
    watchSuccess.value = '已標記為查看過'
  } catch (error) {
    watchError.value = error instanceof Error ? error.message : '狀態無法更新'
  } finally {
    updatingWatchConditionId.value = null
  }
}

async function toggleWatchConditionEnabled(condition: WatchCondition): Promise<void> {
  if (!supabase || !currentUser.value) {
    watchError.value = '請先使用 Google 登入'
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
    watchSuccess.value = savedCondition.enabled ? '條件已重新啟用' : '條件已停用'
  } catch (error) {
    watchError.value = error instanceof Error ? error.message : '狀態無法更新'
  } finally {
    updatingWatchConditionId.value = null
  }
}

async function saveJournalEntry(): Promise<void> {
  journalError.value = ''
  journalSuccess.value = ''

  if (!supabase || !currentUser.value) {
    journalError.value = '請先使用 Google 登入，才能保存投資筆記'
    return
  }
  if (!journalForm.entryDate || !journalForm.content.trim()) {
    journalError.value = '請填寫日期與筆記內容'
    return
  }

  journalSaving.value = true

  try {
    const payload = {
      entry_date: journalForm.entryDate,
      content: journalForm.content.trim(),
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
      .select('id, entry_date, content, created_at, updated_at')
      .single()

    if (error) throw error

    const savedEntry: JournalEntry = {
      id: data.id,
      entryDate: data.entry_date,
      content: data.content,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    }
    journalEntries.value = editingJournalId.value
      ? journalEntries.value.map((entry) =>
          entry.id === savedEntry.id ? savedEntry : entry,
        )
      : [savedEntry, ...journalEntries.value]
    const wasEditing = Boolean(editingJournalId.value)
    cancelJournalEdit()
    journalSuccess.value = wasEditing ? '這段投資筆記已更新' : '這段投資筆記已保存'
  } catch (error) {
    journalError.value = error instanceof Error ? error.message : '投資筆記無法保存或更新'
  } finally {
    journalSaving.value = false
  }
}

function startJournalEdit(entry: JournalEntry): void {
  journalError.value = ''
  journalSuccess.value = ''
  editingJournalId.value = entry.id
  journalForm.entryDate = entry.entryDate
  journalForm.content = entry.content
}

function cancelJournalEdit(): void {
  editingJournalId.value = null
  journalForm.entryDate = todayInTaipei()
  journalForm.content = ''
}

async function deleteJournalEntry(entry: JournalEntry): Promise<void> {
  if (!supabase || !currentUser.value) {
    journalError.value = '請先使用 Google 登入'
    return
  }
  if (!window.confirm('確定要刪除這篇投資筆記嗎？刪除後無法復原。')) return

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
    journalSuccess.value = '投資筆記已刪除'
  } catch (error) {
    journalError.value = error instanceof Error ? error.message : '投資筆記無法刪除'
  } finally {
    deletingJournalId.value = null
  }
}

async function ensureCloudPortfolio(): Promise<string> {
  if (!supabase || !currentUser.value) {
    throw new Error('請先使用 Google 登入')
  }
  if (portfolioId.value) return portfolioId.value
  if (!initialPortfolio.value) {
    throw new Error('請先設定起始資產')
  }

  const { data, error } = await supabase
    .from('portfolios')
    .insert({
      user_id: currentUser.value.id,
      state: initialPortfolio.value,
      initial_state: initialPortfolio.value,
    })
    .select('id')
    .single()

  if (error) throw error
  portfolioId.value = data.id
  return data.id
}

async function persistTrade(
  trade: Trade,
  nextPortfolio: PortfolioState,
  occurredAt: string,
): Promise<TransactionRecord> {
  if (!supabase || !currentUser.value) {
    throw new Error('請先使用 Google 登入')
  }

  const currentPortfolioId = await ensureCloudPortfolio()
  const { data, error } = await supabase.rpc('save_trade', {
    p_portfolio_id: currentPortfolioId,
    p_side: trade.side,
    p_market: trade.market,
    p_symbol: trade.symbol,
    p_quantity: trade.quantity,
    p_price: trade.price,
    p_currency: trade.currency,
    p_occurred_at: occurredAt,
    p_state: nextPortfolio,
  })

  if (error) throw error
  if (!data?.id || !data?.occurred_at || !data?.created_at) {
    throw new Error('Supabase 未回傳交易紀錄')
  }

  return {
    ...trade,
    id: data.id,
    occurredAt: data.occurred_at,
    createdAt: data.created_at,
  }
}

function toggleTradeForm(): void {
  if (!initialPortfolio.value && currentUser.value) {
    tradeError.value = '請先設定起始資產，才能開始建立交易紀錄'
    return
  }
  showTradeForm.value = !showTradeForm.value
  editingTransactionId.value = null
  tradeError.value = ''
  tradeSuccess.value = ''
}

function sortTransactions(records: TransactionRecord[]): TransactionRecord[] {
  return [...records].sort((left, right) =>
    right.occurredAt.localeCompare(left.occurredAt) ||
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
  tradeError.value = ''
  tradeSuccess.value = ''
  editingTransactionId.value = transaction.id
  showTradeForm.value = true
}

async function saveInitialPortfolio(state: PortfolioState): Promise<void> {
  tradeError.value = ''
  tradeSuccess.value = ''

  if (!supabase || !currentUser.value) {
    tradeError.value = '請先使用 Google 登入，才能設定起始資產'
    return
  }

  settingInitialPortfolio.value = true
  try {
    const parsedInitialPortfolio = parsePortfolioState(state)
    const nextPortfolio = replayTrades(parsedInitialPortfolio, transactions.value)

    if (portfolioId.value) {
      const { error } = await supabase.rpc('set_initial_portfolio', {
        p_portfolio_id: portfolioId.value,
        p_initial_state: parsedInitialPortfolio,
        p_state: nextPortfolio,
      })
      if (error) throw error
    } else {
      const { data, error } = await supabase
        .from('portfolios')
        .insert({
          user_id: currentUser.value.id,
          state: nextPortfolio,
          initial_state: parsedInitialPortfolio,
        })
        .select('id')
        .single()
      if (error) throw error
      portfolioId.value = data.id
    }

    initialPortfolio.value = parsedInitialPortfolio
    portfolio.value = nextPortfolio
    isPreviewPortfolio.value = false
    await loadMarketPrices(nextPortfolio)
    await refreshDailyAssetSnapshots(currentUser.value.id)
    tradeSuccess.value = '起始資產已設定，可以開始編輯交易紀錄'
  } catch (error) {
    tradeError.value = error instanceof Error ? error.message : '起始資產無法保存，請檢查資料'
  } finally {
    settingInitialPortfolio.value = false
  }
}

async function submitTrade(draft: TradeDraft): Promise<void> {
  tradeError.value = ''
  tradeSuccess.value = ''

  if (authLoading.value || dataLoading.value) {
    tradeError.value = '正在確認登入與資料狀態，請稍候再試'
    return
  }
  if (!supabase || !currentUser.value) {
    tradeError.value = '請先使用 Google 登入，才能保存交易紀錄'
    return
  }

  savingTrade.value = true

  try {
    if (!initialPortfolio.value) throw new Error('請先設定起始資產')
    const trade = tradeFromDraft(draft)
    const nextPortfolio = replayTrades(initialPortfolio.value, [
      ...transactions.value,
      { ...trade, id: 'pending-trade', occurredAt: draft.occurredAt, createdAt: new Date().toISOString() },
    ])
    const priceKey = holdingKey(trade.market, trade.symbol)
    const savedTransaction = await persistTrade(trade, nextPortfolio, draft.occurredAt)

    marketPrices.value = {
      ...marketPrices.value,
      [priceKey]: trade.price,
    }
    isPreviewPortfolio.value = false
    portfolio.value = nextPortfolio
    transactions.value = sortTransactions([...transactions.value, savedTransaction])
    void (async () => {
      await loadMarketPrices(nextPortfolio)
      if (currentUser.value) await refreshDailyAssetSnapshots(currentUser.value.id)
      await loadTodayConclusion()
      await loadNewsSummary()
    })()
    tradeSuccess.value = `${trade.side === 'buy' ? '買入' : '賣出'} ${trade.symbol} 已記錄`
    showTradeForm.value = false
  } catch (error) {
    tradeError.value = error instanceof Error ? error.message : '交易無法保存，請檢查輸入內容'
  } finally {
    savingTrade.value = false
  }
}

async function updateTransaction(draft: TradeDraft): Promise<void> {
  if (!supabase || !currentUser.value || !portfolioId.value || !initialPortfolio.value || !editingTransaction.value) {
    tradeError.value = '請先使用 Google 登入並設定起始資產'
    return
  }

  tradeError.value = ''
  tradeSuccess.value = ''
  savingTrade.value = true

  try {
    const trade = tradeFromDraft(draft)
    const nextTransactions = transactions.value.map((transaction) =>
      transaction.id === editingTransaction.value?.id
        ? { ...trade, id: transaction.id, occurredAt: draft.occurredAt }
        : transaction,
    )
    const nextPortfolio = replayTrades(initialPortfolio.value, nextTransactions)
    const { data, error } = await supabase.rpc('replace_trade', {
      p_portfolio_id: portfolioId.value,
      p_trade_id: editingTransaction.value.id,
      p_side: trade.side,
      p_market: trade.market,
      p_symbol: trade.symbol,
      p_quantity: trade.quantity,
      p_price: trade.price,
      p_currency: trade.currency,
      p_occurred_at: draft.occurredAt,
      p_state: nextPortfolio,
    })
    if (error) throw error
    if (!data?.occurred_at) throw new Error('Supabase 未回傳更新後的交易紀錄')

    portfolio.value = nextPortfolio
    transactions.value = sortTransactions(nextTransactions)
    marketPrices.value = { ...marketPrices.value, [holdingKey(trade.market, trade.symbol)]: trade.price }
    cancelTransactionEdit()
    tradeSuccess.value = '交易紀錄已更新，投資組合已重新計算'
    void loadMarketPrices(nextPortfolio)
  } catch (error) {
    tradeError.value = error instanceof Error ? error.message : '交易紀錄無法更新'
  } finally {
    savingTrade.value = false
  }
}

async function deleteTransaction(transaction: TransactionRecord): Promise<void> {
  if (!supabase || !currentUser.value || !portfolioId.value || !initialPortfolio.value) {
    tradeError.value = '請先使用 Google 登入並設定起始資產'
    return
  }
  if (!window.confirm(`確定要永久刪除 ${transaction.symbol} 的這筆交易嗎？刪除後無法復原。`)) return

  tradeError.value = ''
  tradeSuccess.value = ''
  deletingTransactionId.value = transaction.id

  try {
    const nextTransactions = transactions.value.filter((item) => item.id !== transaction.id)
    const nextPortfolio = replayTrades(initialPortfolio.value, nextTransactions)
    const { error } = await supabase.rpc('delete_trade', {
      p_portfolio_id: portfolioId.value,
      p_trade_id: transaction.id,
      p_state: nextPortfolio,
    })
    if (error) throw error

    portfolio.value = nextPortfolio
    transactions.value = nextTransactions
    if (editingTransactionId.value === transaction.id) cancelTransactionEdit()
    tradeSuccess.value = '交易紀錄已刪除，投資組合已重新計算'
    void loadMarketPrices(nextPortfolio)
  } catch (error) {
    tradeError.value = error instanceof Error ? error.message : '交易紀錄無法刪除'
  } finally {
    deletingTransactionId.value = null
  }
}

async function signInWithGoogle(): Promise<void> {
  if (!supabase) {
    authError.value = '缺少 Supabase 環境變數'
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

onMounted(async () => {
  journalForm.entryDate = todayInTaipei()

  if (!supabase) {
    authError.value = '缺少 Supabase 環境變數'
    authLoading.value = false
    return
  }

  const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
    currentUser.value = session?.user ?? null
    if (event === 'SIGNED_OUT') {
      resetPreviewState()
      void loadNewsSummary()
      return
    }
    if (event === 'SIGNED_IN' && session) {
      window.setTimeout(() => void loadCloudPortfolio(session.user.id), 0)
    }
  })
  authSubscription = authListener.subscription

  try {
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error

    currentUser.value = data.session?.user ?? null
    if (data.session) await loadCloudPortfolio(data.session.user.id)
    else await loadNewsSummary()
  } catch (error) {
    authError.value = error instanceof Error ? error.message : '無法確認 Google 登入狀態'
  } finally {
    authLoading.value = false
  }
})

onUnmounted(() => {
  authSubscription?.unsubscribe()
})
</script>

<template>
<div class="shell">
    <aside class="sidebar" aria-label="主要導覽">
      <div class="brand">
        <div class="brand-mark" aria-hidden="true">意</div>
        <div>
          <p class="brand-name">投資日誌</p>
          <p class="brand-caption">每天留一點時間給自己</p>
        </div>
      </div>

      <p class="sidebar-note">不用急著做決定，<br>先把今天看懂。</p>

      <p class="nav-label">今天要看什麼</p>
      <nav class="nav">
        <a class="nav-link nav-link-active" href="#today" aria-current="page">今日一覽</a>
        <a class="nav-link" href="#news">新聞整理</a>
        <a class="nav-link" href="#portfolio">我的投資</a>
        <a class="nav-link" href="#snapshots">資產快照</a>
        <a class="nav-link" href="#goals">生活目標</a>
        <a class="nav-link" href="#attention">需要留意</a>
        <a class="nav-link" href="#notes">投資筆記</a>
      </nav>

      <div class="sidebar-footer">
        <div class="updated">今天日期</div>
        <p>{{ todayShortLabel }}<br>時間以台北為準</p>
      </div>
    </aside>

    <main id="today" class="content">
      <header class="page-head">
        <div>
          <p class="page-kicker">{{ todayLabel }}</p>
          <h1>早安，今天先看一眼。</h1>
        </div>
        <div class="head-meta">
          <span>今日一覽</span>
          <strong>最後更新 09:12 · 台北時間</strong>
        </div>
      </header>

      <section class="auth-bar" aria-label="資料保存與登入狀態">
        <div>
          <p class="auth-label">資料保存</p>
          <strong v-if="authLoading">正在確認登入狀態…</strong>
          <strong v-else-if="currentUser && dataLoading">已連線 · 正在同步資料…</strong>
          <strong v-else-if="currentUser">已連線 · {{ currentUser.email }}</strong>
          <strong v-else>目前是預覽資料，登入後才能保存交易。</strong>
          <span v-if="currentUser && isPreviewPortfolio && !dataLoading" class="auth-preview-note">目前仍顯示示範資料，保存第一筆交易後會建立你的雲端投資組合。</span>
          <p v-if="authError" class="auth-error" role="alert">{{ authError }}</p>
        </div>
        <button
          class="portfolio-button auth-button"
          type="button"
          :disabled="authLoading || dataLoading"
          @click="currentUser ? signOut() : signInWithGoogle()"
        >
          {{ authLoading ? '確認中…' : currentUser ? '登出' : '使用 Google 登入' }}
        </button>
      </section>

      <div class="dashboard">
        <section class="module summary" aria-labelledby="summary-title">
          <div class="module-head">
            <div class="module-title">
              <span class="number" aria-hidden="true">01</span>
              <div>
                <p class="label">今天的整理</p>
                <h2 id="summary-title">AI 今日中性結論</h2>
              </div>
            </div>
            <span class="tag tag-warm">中性整理</span>
          </div>
          <p v-if="todayConclusionLoading" class="summary-lead">正在整理你的今日資料…</p>
          <p v-else class="summary-lead">{{ todayConclusion.conclusion }}</p>
          <p v-if="todayConclusionError" class="summary-note summary-warning" role="status">{{ todayConclusionError }}</p>
          <p v-else class="summary-note">這裡只整理已更新的資料，不代表買賣建議。</p>
          <details v-if="todayConclusion.details.length > 0" class="summary-details">
            <summary>展開整理細節</summary>
            <ul>
              <li v-for="detail in todayConclusion.details" :key="detail">{{ detail }}</li>
            </ul>
          </details>
          <div class="summary-meta" aria-label="AI 摘要資料">
            <div class="meta-cell"><span>生成時間</span><strong>{{ todayConclusion.generatedAt ? formatTransactionDate(todayConclusion.generatedAt) : '尚未生成' }}</strong></div>
            <div class="meta-cell"><span>使用資料</span><strong>{{ quoteUpdatedAt ? `行情 ${formatTransactionDate(quoteUpdatedAt)}` : '目前投資組合資料' }}</strong></div>
            <div class="meta-cell"><span>摘要狀態</span><strong :class="{ good: !todayConclusionError && !todayConclusionLoading && Boolean(todayConclusion.generatedAt) }">{{ todayConclusionLoading ? '生成中' : todayConclusionError ? '待處理' : todayConclusion.generatedAt ? '資料完整' : '等待登入' }}</strong></div>
          </div>
        </section>

        <NewsDigest
          :articles="newsArticles"
          :summary="newsSummary"
          :loading="newsLoading"
          :error="newsError"
          :fetched-at="newsFetchedAt"
        />

        <div class="two-column">
          <section id="portfolio" class="module" aria-labelledby="portfolio-title" :aria-busy="dataLoading">
            <div class="module-head">
              <div class="module-title">
                <span class="number" aria-hidden="true">02</span>
                <div>
                  <p class="label">目前的紀錄</p>
                  <h2 id="portfolio-title">投資組合目前狀態</h2>
                </div>
              </div>
              <div class="portfolio-actions">
                <a class="portfolio-button" href="#transactions">交易紀錄</a>
                <span class="tag">{{ dataLoading ? '同步中…' : isPreviewPortfolio ? '示範資料' : '雲端資料' }}</span>
              </div>
            </div>

            <p v-if="dataLoading" class="data-status" role="status">正在讀取你的雲端投資資料…</p>

            <template v-else>
            <div class="metric-row">
              <div>
                <p class="metric-label">投資組合總額</p>
                <p class="metric">{{ formatMoney(portfolioSummary.totalValue, portfolioSummary.displayCurrency) }}</p>
              </div>
            </div>

            <svg
              class="allocation-pie-svg"
              viewBox="0 0 220 220"
              role="img"
              :aria-label="`投資配置圓餅圖，共 ${allocationSegments.length} 個可查看項目`"
            >
              <a
                v-for="segment in allocationSegments"
                :key="segment.key"
                class="allocation-pie-link"
                :href="segment.href"
                :aria-label="`查看${segment.label}詳細狀態`"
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
              <a class="allocation-detail-link" href="#portfolio-details">查看持股明細</a>
            </div>

            <div id="portfolio-details" class="portfolio-details">
              <div v-if="portfolioSummary.holdings.length > 0" class="holdings">
                <div
                  v-for="holding in portfolioSummary.holdings"
                  :id="holdingDetailId(holding.market, holding.symbol)"
                  :key="holdingKey(holding.market, holding.symbol)"
                  class="holding"
                >
                  <div>
                    <strong>{{ holdingNames[holdingKey(holding.market, holding.symbol)] ?? holding.symbol }}</strong>
                    <span>{{ holding.symbol }} · 持有 {{ formatQuantity(holding.quantity) }} 股</span>
                    <span>現價 {{ formatMoney(holding.currentPrice, holding.currency) }} · 平均成本 {{ formatMoney(holding.averageCost, holding.currency) }}</span>
                  </div>
                  <div class="holding-value">
                    <strong>{{ formatMoney(holding.marketValue, holding.currency) }}</strong>
                    <span>占比 {{ formatPercent(holding.allocation) }}</span>
                    <span>未實現 {{ formatSignedMoney(holding.unrealizedPnl, holding.currency) }}</span>
                  </div>
                </div>
              </div>
              <p v-else class="portfolio-empty-copy">目前還沒有持股，新增第一筆買入後會顯示在這裡。</p>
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
            <p class="footnote">個別持股以原始幣別顯示；總額與配置以台幣換算。</p>
            </template>
            <p v-if="quoteLoading" class="data-status" role="status">正在更新最新價格…</p>
            <p v-else-if="quoteError" class="data-warning" role="status">{{ quoteError }}</p>
            <p v-else-if="quoteUpdatedAt" class="footnote">行情更新於 {{ formatTransactionDate(quoteUpdatedAt) }}；來源：{{ quoteSourceLabel }}；收市後顯示最近一次可用價格。</p>
          </section>

          <section id="goals" class="module goal" aria-labelledby="goal-title">
            <div class="module-head">
              <div class="module-title">
                <span class="number" aria-hidden="true">03</span>
                <div>
                  <p class="label">想去的地方</p>
                  <h2 id="goal-title">生活目標</h2>
                </div>
              </div>
              <div class="portfolio-actions">
                <button v-if="currentUser" class="portfolio-button" type="button" @click="toggleGoalForm">
                  {{ showGoalForm ? '收起表單' : '新增目標' }}
                </button>
                <span class="tag">{{ currentUser ? goalCountLabel : '示範資料' }}</span>
              </div>
            </div>

            <p v-if="goalLoading" class="data-status" role="status">正在讀取你的生活目標…</p>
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
            <p class="footnote">生活目標以台幣記錄；這裡只記下目前走到哪裡，不估算達成機率。</p>
          </section>
        </div>

        <section id="snapshots" class="module snapshot-module" aria-labelledby="snapshots-title" :aria-busy="snapshotLoading">
          <div class="module-head">
            <div class="module-title">
              <span class="number" aria-hidden="true">06</span>
              <div>
                <p class="label">每天留一個位置</p>
                <h2 id="snapshots-title">每日資產快照</h2>
              </div>
            </div>
            <span class="tag">最近 30 天</span>
          </div>
          <p v-if="snapshotLoading" class="data-status" role="status">正在讀取資產快照…</p>
          <AssetSnapshotChart v-else :snapshots="assetSnapshots" />
          <p v-if="snapshotError" class="form-message form-message-error" role="alert">{{ snapshotError }}</p>
          <p class="footnote">登入並完成行情更新後，每天只保存一次當下的總資產、股票市值與現金。</p>
        </section>

        <section id="transactions" class="module transaction-empty" aria-labelledby="transactions-title">
          <div class="module-head">
            <div class="module-title">
              <span class="number" aria-hidden="true">07</span>
              <div>
                <p class="label">完整紀錄</p>
                <h2 id="transactions-title">交易紀錄</h2>
              </div>
            </div>
            <div class="portfolio-actions">
              <button class="portfolio-button" type="button" @click="toggleTradeForm">
                {{ showTradeForm ? '收起表單' : '新增交易' }}
              </button>
              <span class="tag">{{ transactionCountLabel }}</span>
            </div>
          </div>

          <InitialPortfolioForm
            v-if="currentUser && !initialPortfolio"
            :saving="settingInitialPortfolio"
            :error="tradeError"
            @save="saveInitialPortfolio"
          />
          <TradeForm
            v-else-if="showTradeForm"
            :transaction="editingTransaction"
            :saving="savingTrade || authLoading || dataLoading"
            :error="tradeError"
            @save="editingTransaction ? updateTransaction($event) : submitTrade($event)"
            @cancel="cancelTransactionEdit"
          />
          <p v-else-if="tradeError" class="form-message form-message-error" role="alert">{{ tradeError }}</p>
          <p v-if="tradeSuccess" class="form-message form-message-success" role="status">{{ tradeSuccess }}</p>

          <TransactionList
            :transactions="transactions"
            :deleting-id="deletingTransactionId"
            :editable="Boolean(currentUser && initialPortfolio)"
            @edit="startTransactionEdit"
            @delete="deleteTransaction"
          />
          <p v-if="transactions.length === 0" class="transaction-empty-copy">{{ isPreviewPortfolio ? '目前顯示示範資料；登入後新增交易即可開始建立自己的紀錄。' : '目前還沒有交易紀錄，之後新增的買入或賣出會顯示在這裡。' }}</p>
          <p class="footnote">{{ currentUser && !isPreviewPortfolio ? '交易資料已保存到你的雲端帳戶。' : '沒有交易也沒關係，有交易時再記錄即可。' }}</p>
        </section>

        <section id="notes" class="module journal-module" aria-labelledby="notes-title">
          <div class="module-head">
            <div class="module-title">
              <span class="number" aria-hidden="true">08</span>
              <div>
                <p class="label">留給自己的話</p>
                <h2 id="notes-title">投資筆記</h2>
              </div>
            </div>
            <span class="tag">{{ currentUser ? `${journalEntries.length} 篇` : '登入後保存' }}</span>
          </div>

          <p class="journal-intro">今天沒有交易也沒關係，可以記下你看到的事情、當下的感受，或想留給未來自己的提醒。</p>

          <form v-if="currentUser" class="journal-form" @submit.prevent="saveJournalEntry">
            <div class="journal-field">
              <label for="journal-date">日期</label>
              <input id="journal-date" v-model="journalForm.entryDate" type="date" required>
            </div>
            <div class="journal-field journal-content-field">
              <label for="journal-content">今天想記下什麼？</label>
              <textarea id="journal-content" v-model="journalForm.content" rows="4" maxlength="2000" placeholder="例如：今天沒有交易，但我注意到自己看到下跌時很焦慮。" required></textarea>
            </div>
            <button class="portfolio-button journal-submit" type="submit" :disabled="journalLoading || journalSaving || dataLoading">
              {{ journalSaving ? '保存中…' : editingJournalId ? '更新筆記' : '保存筆記' }}
            </button>
            <button v-if="editingJournalId" class="journal-cancel-button" type="button" :disabled="journalSaving" @click="cancelJournalEdit">取消編輯</button>
          </form>
          <p v-else class="transaction-empty-copy">使用 Google 登入後，就可以留下不需要交易也成立的投資筆記。</p>
          <p v-if="journalError" class="form-message form-message-error" role="alert">{{ journalError }}</p>
          <p v-if="journalSuccess" class="form-message form-message-success" role="status">{{ journalSuccess }}</p>

          <div v-if="journalEntries.length > 0" class="journal-list">
            <article v-for="entry in journalEntries" :key="entry.id" class="journal-entry">
              <div class="journal-entry-head">
                <time :datetime="entry.entryDate">{{ formatJournalDate(entry.entryDate) }}</time>
                <span>更新於 {{ formatTransactionDate(entry.updatedAt) }}</span>
              </div>
              <p>{{ entry.content }}</p>
              <div class="journal-entry-actions">
                <button class="journal-edit-button" type="button" @click="startJournalEdit(entry)">編輯</button>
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
          <p v-else-if="currentUser && !journalLoading" class="transaction-empty-copy">還沒有投資筆記，今天可以先寫下一小段。</p>
          <p v-if="journalLoading" class="footnote">正在讀取你的投資筆記…</p>
        </section>

        <div class="lower-grid">
          <section id="attention" class="module" aria-labelledby="attention-title" :aria-busy="watchLoading">
            <div class="module-head">
              <div class="module-title">
                <span class="number" aria-hidden="true">04</span>
                <div>
                  <p class="label">把原因寫清楚</p>
                  <h2 id="attention-title">需要留意</h2>
                </div>
              </div>
              <div class="portfolio-actions">
                <button v-if="currentUser" class="portfolio-button" type="button" @click="toggleWatchForm">
                  {{ showWatchForm ? '收起表單' : '新增條件' }}
                </button>
                <span class="tag">{{ currentUser ? watchCountLabel : '示範資料' }}</span>
              </div>
            </div>

            <p v-if="watchLoading" class="data-status" role="status">正在讀取你的需要留意條件…</p>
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
            <p class="footnote">這裡記錄你設定的條件；條件判定只使用每日收盤價，不替你做風險判斷。</p>
          </section>

          <section class="module" aria-labelledby="market-title">
            <div class="module-head">
              <div class="module-title">
                <span class="number" aria-hidden="true">05</span>
                <div>
                  <p class="label">今天的天氣圖</p>
                  <h2 id="market-title">市場背景</h2>
                </div>
              </div>
              <span class="tag">台股／美股</span>
            </div>

            <div class="list">
              <div class="market-row">
                <div class="market-name"><strong>台灣加權指數</strong><span>2026.08.17 · TWSE</span></div>
                <div class="market-value"><strong>23,412.16</strong><span>+0.42%</span></div>
              </div>
              <div class="market-row">
                <div class="market-name"><strong>S&amp;P 500</strong><span>2026.08.15 · S&amp;P DJI</span></div>
                <div class="market-value"><strong>6,431.37</strong><span>−0.18%</span></div>
              </div>
              <div class="market-row">
                <div class="market-name"><strong>市場緊張程度</strong><span>2026.08.15 · Cboe</span></div>
                <div class="market-value"><strong>VIX 18.4</strong><span>中性區間</span></div>
              </div>
              <div class="market-row">
                <div class="market-name"><strong>市場參與廣度</strong><span>2026.08.15 · S&amp;P 500</span></div>
                <div class="market-value"><strong>上漲 54%</strong><span>下跌 46%</span></div>
              </div>
            </div>
            <p class="footnote">市場背景提供指標與日期，不合併成單一市場分數。</p>
          </section>
        </div>
      </div>

      <footer class="footer">
        <span>今天看完，也可以先去過你的生活。</span>
        <span>資料日期與來源均以各區塊標示為準。</span>
      </footer>
    </main>
  </div>
</template>

<style>
:root {
      --paper: oklch(0.965 0.026 85);
      --paper-deep: oklch(0.93 0.035 78);
      --card: oklch(0.992 0.012 85);
      --ink: oklch(0.28 0.03 58);
      --muted: oklch(0.52 0.028 65);
      --quiet: oklch(0.66 0.02 65);
      --line: oklch(0.86 0.035 76);
      --line-light: oklch(0.91 0.025 76);
      --terracotta: oklch(0.55 0.13 35);
      --terracotta-soft: oklch(0.925 0.05 55);
      --leaf: oklch(0.48 0.09 145);
      --leaf-soft: oklch(0.91 0.04 145);
      --sky: oklch(0.48 0.075 235);
      --sky-soft: oklch(0.92 0.03 235);
      --sun: oklch(0.72 0.12 80);
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --serif: Georgia, "Noto Serif TC", "Songti TC", serif;
      --sans: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }

    * { box-sizing: border-box; }

    html {
      background: var(--paper);
      scroll-behavior: smooth;
    }

    body {
      min-width: 320px;
      margin: 0;
      color: var(--ink);
      background: var(--paper);
      font-family: var(--sans);
      font-size: 14px;
      line-height: 1.55;
      font-synthesis: none;
    }

    a { color: inherit; text-decoration: none; }

    a:focus-visible {
      outline: 2px solid var(--terracotta);
      outline-offset: 4px;
    }

    .shell {
      display: grid;
      grid-template-columns: 225px minmax(0, 1fr);
      min-height: 100vh;
    }

    .sidebar {
      display: flex;
      flex-direction: column;
      padding: 31px 20px 24px;
      border-right: 1px solid var(--line);
      background: var(--paper-deep);
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 11px;
      padding: 0 8px;
    }

    .brand-mark {
      display: grid;
      width: 35px;
      height: 35px;
      place-items: center;
      border: 1px solid var(--terracotta);
      border-radius: 50%;
      color: var(--terracotta);
      font-family: var(--serif);
      font-size: 18px;
    }

    .brand-name {
      margin: 0;
      font-family: var(--serif);
      font-size: 15px;
      font-weight: 700;
    }

    .brand-caption {
      margin: 1px 0 0;
      color: var(--muted);
      font-size: 10px;
    }

    .sidebar-note {
      margin: 53px 8px 27px;
      color: var(--muted);
      font-family: var(--serif);
      font-size: 15px;
      font-style: italic;
      line-height: 1.65;
    }

    .sidebar-note::before {
      display: block;
      width: 20px;
      height: 2px;
      margin-bottom: 11px;
      background: var(--terracotta);
      content: "";
    }

    .nav-label {
      margin: 0 9px 10px;
      color: var(--quiet);
      font-size: 10px;
      letter-spacing: 0.08em;
    }

    .nav {
      display: grid;
      gap: 3px;
    }

    .nav-link {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 42px;
      padding: 0 10px;
      border-radius: 8px;
      color: var(--muted);
      font-size: 12px;
      transition: background 160ms ease-out, color 160ms ease-out;
    }

    .nav-link::before {
      width: 6px;
      height: 6px;
      border: 1px solid currentColor;
      border-radius: 50%;
      content: "";
    }

    .nav-link:hover {
      background: var(--card);
      color: var(--ink);
    }

    .nav-link-active {
      background: var(--terracotta-soft);
      color: var(--terracotta);
      font-weight: 700;
    }

    .sidebar-footer {
      margin-top: auto;
      padding: 15px 9px 0;
      border-top: 1px solid var(--line);
    }

    .updated {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--leaf);
      font-size: 11px;
      font-weight: 700;
    }

    .updated::before {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
      content: "";
    }

    .sidebar-footer p {
      margin: 7px 0 0;
      color: var(--muted);
      font-size: 10px;
      line-height: 1.65;
    }

    .content {
      width: min(100%, 1110px);
      margin: 0 auto;
      padding: 42px 52px 31px;
    }

    .page-head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 25px;
      padding-bottom: 28px;
      border-bottom: 1px solid var(--line);
    }

    .page-kicker {
      margin: 0 0 7px;
      color: var(--terracotta);
      font-size: 11px;
    }

    h1, h2, p { text-wrap: pretty; }

    h1, h2 {
      margin: 0;
      font-family: var(--serif);
      font-weight: 700;
      text-wrap: balance;
    }

    h1 {
      font-size: 32px;
      letter-spacing: -0.035em;
      line-height: 1.1;
    }

    h2 {
      font-size: 17px;
      letter-spacing: -0.02em;
      line-height: 1.3;
    }

    .head-meta {
      display: grid;
      gap: 4px;
      color: var(--muted);
      font-size: 11px;
      text-align: right;
    }

    .head-meta strong {
      color: var(--ink);
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 500;
    }

    .dashboard {
      display: grid;
      gap: 16px;
      padding-top: 21px;
    }

    .module {
      min-width: 0;
      padding: 23px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--card);
      box-shadow: 0 2px 5px oklch(0.4 0.02 70 / 0.045);
    }

    .summary {
      padding: 27px 29px;
      background: oklch(0.985 0.022 76);
    }

    .module-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }

    .module-title {
      display: flex;
      align-items: flex-start;
      gap: 11px;
    }

    .number {
      display: grid;
      width: 25px;
      height: 25px;
      flex: 0 0 25px;
      place-items: center;
      border: 1px solid var(--line);
      border-radius: 50%;
      color: var(--terracotta);
      font-family: var(--mono);
      font-size: 9px;
    }

    .label {
      margin: 0 0 5px;
      color: var(--quiet);
      font-size: 10px;
    }

    .tag {
      display: inline-flex;
      align-items: center;
      min-height: 25px;
      padding: 0 9px;
      border: 1px solid var(--line);
      border-radius: 999px;
      color: var(--muted);
      font-family: var(--mono);
      font-size: 9px;
      white-space: nowrap;
    }

    .tag-warm {
      border-color: oklch(0.75 0.07 50);
      background: var(--terracotta-soft);
      color: var(--terracotta);
    }

    .portfolio-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 8px;
    }

    .portfolio-button {
      display: inline-flex;
      min-height: 25px;
      align-items: center;
      padding: 0 10px;
      border: 1px solid var(--terracotta);
      border-radius: 999px;
      background: transparent;
      color: var(--terracotta);
      font-size: 9px;
      font-weight: 700;
      font-family: inherit;
      white-space: nowrap;
      cursor: pointer;
    }

    .portfolio-button:hover {
      background: var(--terracotta-soft);
    }

    .portfolio-button:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .auth-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
      margin-top: 16px;
      padding: 13px 16px;
      border: 1px solid var(--line);
      border-radius: 9px;
      background: var(--card);
    }

    .auth-label {
      margin: 0 0 3px;
      color: var(--quiet);
      font-size: 9px;
    }

    .auth-bar strong {
      color: var(--ink);
      font-size: 11px;
      font-weight: 600;
    }

    .auth-preview-note {
      display: block;
      margin-top: 4px;
      color: var(--muted);
      font-size: 10px;
    }

    .auth-error {
      margin: 4px 0 0;
      color: var(--terracotta);
      font-size: 10px;
    }

    .auth-button {
      flex: 0 0 auto;
      min-height: 32px;
    }

    .summary-lead {
      max-width: 71ch;
      margin: 25px 0 0 36px;
      font-family: var(--serif);
      font-size: 20px;
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.65;
    }

    .summary-note {
      max-width: 72ch;
      margin: 9px 0 0 36px;
      color: var(--muted);
      font-size: 11px;
      line-height: 1.75;
    }

    .summary-warning {
      color: var(--terracotta);
    }

    .summary-details {
      margin: 18px 0 0 36px;
      color: var(--muted);
      font-size: 11px;
    }

    .summary-details summary {
      width: fit-content;
      color: var(--terracotta);
      cursor: pointer;
      font-weight: 700;
    }

    .summary-details ul {
      display: grid;
      gap: 5px;
      margin: 10px 0 0;
      padding-left: 18px;
    }

    .summary-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 22px;
      margin: 22px 0 0 36px;
      padding-top: 15px;
      border-top: 1px solid var(--line);
    }

    .meta-cell {
      display: grid;
      gap: 3px;
    }

    .meta-cell span {
      color: var(--quiet);
      font-size: 9px;
    }

    .meta-cell strong {
      color: var(--muted);
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 500;
    }

    .meta-cell .good { color: var(--leaf); }

    .two-column {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(285px, 0.8fr);
      gap: 16px;
    }

    .metric-row {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      margin-top: 28px;
    }

    .data-status,
    .portfolio-empty-copy {
      margin: 28px 0 0;
      color: var(--muted);
      font-family: var(--serif);
      font-size: 15px;
    }

    .data-warning {
      margin: 14px 0 0;
      color: var(--terracotta);
      font-size: 10px;
      line-height: 1.6;
    }

    .metric-label {
      margin: 0 0 5px;
      color: var(--muted);
      font-size: 10px;
    }

    .metric {
      margin: 0;
      font-family: var(--mono);
      font-size: 27px;
      letter-spacing: -0.06em;
      line-height: 1;
    }

    .allocation-pie-svg {
      display: block;
      width: 220px;
      max-width: 100%;
      height: auto;
      aspect-ratio: 1;
      margin-top: 23px;
      margin-right: auto;
      margin-left: auto;
      border: 1px solid var(--line);
      border-radius: 50%;
      background: var(--paper-deep);
    }

    .allocation-pie-link {
      cursor: pointer;
    }

    .allocation-pie-segment {
      stroke: var(--card);
      stroke-width: 1;
      vector-effect: non-scaling-stroke;
      transition: filter 0.15s ease;
    }

    .allocation-pie-link:hover .allocation-pie-segment {
      filter: brightness(1.08);
    }

    .allocation-pie-link:focus-visible .allocation-pie-segment {
      stroke: var(--ink);
      stroke-width: 3;
    }

    .allocation-note {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      margin-top: 9px;
      color: var(--muted);
      font-size: 10px;
    }

    .allocation-note span {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .allocation-detail-link {
      color: var(--terracotta);
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    .portfolio-details {
      scroll-margin-top: 24px;
    }

    .allocation-note i {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }

    .allocation-cash-dot { background: var(--sun); }

    .holdings {
      display: grid;
      margin-top: 21px;
      border-top: 1px solid var(--line-light);
    }

    .portfolio-empty-copy {
      margin-top: 21px;
    }

    .holding {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 12px 0;
      border-bottom: 1px solid var(--line-light);
      scroll-margin-top: 24px;
    }

    .holding div {
      display: grid;
      gap: 2px;
    }

    .holding strong {
      font-size: 11px;
      font-weight: 650;
    }

    .holding span {
      color: var(--quiet);
      font-family: var(--mono);
      font-size: 9px;
    }

    .holding-value {
      text-align: right;
    }

    .goal {
      display: flex;
      flex-direction: column;
    }

    .goal-main { margin-top: 29px; }

    .goal-name {
      margin: 0;
      font-family: var(--serif);
      font-size: 16px;
      font-weight: 700;
    }

    .goal-date {
      margin: 4px 0 0;
      color: var(--quiet);
      font-family: var(--mono);
      font-size: 9px;
    }

    .goal-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 14px;
      margin-top: 23px;
    }

    .goal-head span {
      color: var(--muted);
      font-size: 10px;
    }

    .goal-percent {
      color: var(--leaf);
      font-family: var(--mono);
      font-size: 25px;
    }

    .progress {
      height: 9px;
      margin-top: 8px;
      overflow: hidden;
      border-radius: 999px;
      background: var(--paper-deep);
    }

    .progress span {
      display: block;
      width: 34.6%;
      height: 100%;
      background: var(--leaf);
    }

    .goal-values {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      margin-top: 14px;
    }

    .goal-values div {
      display: grid;
      gap: 3px;
    }

    .goal-values div:last-child { text-align: right; }

    .goal-values span {
      color: var(--quiet);
      font-size: 9px;
    }

    .goal-values strong {
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 500;
    }

    .goal-note {
      margin: auto 0 0;
      padding-top: 19px;
      color: var(--muted);
      font-size: 10px;
      line-height: 1.7;
    }

    .transaction-empty {
      scroll-margin-top: 20px;
    }

    .transaction-empty-copy {
      margin: 25px 0 0;
      color: var(--muted);
      font-family: var(--serif);
      font-size: 16px;
    }

    .trade-form {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 13px;
      margin-top: 21px;
      padding-top: 19px;
      border-top: 1px solid var(--line-light);
    }

    .initial-portfolio-form {
      display: grid;
      gap: 12px;
      margin-top: 21px;
      padding-top: 19px;
      border-top: 1px solid var(--line-light);
    }

    .initial-portfolio-form > p {
      margin: 0;
      color: var(--muted);
      font-size: 11px;
    }

    .initial-cash-fields,
    .initial-holding-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    .initial-holdings-head,
    .transaction-actions,
    .trade-form-actions {
      display: flex;
      align-items: center;
      gap: 9px;
    }

    .initial-holdings-head { justify-content: space-between; margin-top: 4px; }

    .initial-holding-row {
      grid-template-columns: 0.8fr 1fr 1fr 1fr auto;
      align-items: center;
    }

    .initial-holding-row input,
    .initial-holding-row select {
      min-width: 0;
      border: 1px solid var(--line);
      border-radius: 3px;
      padding: 7px 8px;
      color: var(--ink);
      background: var(--paper);
      font: inherit;
    }

    .trade-field {
      display: grid;
      gap: 5px;
    }

    .trade-field label {
      color: var(--muted);
      font-size: 10px;
    }

    .trade-field input,
    .trade-field select {
      min-height: 36px;
      padding: 0 10px;
      border: 1px solid var(--line);
      border-radius: 7px;
      background: var(--paper);
      color: var(--ink);
      font: inherit;
      font-size: 11px;
    }

    .trade-field input:focus,
    .trade-field select:focus {
      border-color: var(--terracotta);
      outline: 2px solid var(--terracotta-soft);
      outline-offset: 1px;
    }

    .form-message {
      grid-column: 1 / -1;
      margin: 0;
      font-size: 10px;
    }

    .form-message-error { color: var(--terracotta); }
    .form-message-success { color: var(--leaf); }

    .trade-submit {
      justify-self: start;
      min-height: 34px;
      padding: 0 14px;
    }

    .transaction-list {
      display: grid;
      margin-top: 21px;
      border-top: 1px solid var(--line-light);
    }

    .transaction-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 13px 0;
      border-bottom: 1px solid var(--line-light);
    }

    .transaction-copy {
      display: grid;
      gap: 3px;
    }

    .transaction-copy strong {
      font-size: 11px;
      font-weight: 650;
    }

    .transaction-copy span,
    .transaction-row time {
      color: var(--quiet);
      font-family: var(--mono);
      font-size: 9px;
    }

    .transaction-row time {
      flex: 0 0 auto;
    }

    .transaction-actions {
      justify-content: flex-end;
      flex-wrap: wrap;
    }

    .transaction-edit-button,
    .transaction-delete-button {
      border: 0;
      padding: 4px 0;
      cursor: pointer;
      font: inherit;
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    .transaction-edit-button { color: var(--ink); background: transparent; }
    .transaction-delete-button { color: var(--terracotta); background: transparent; }
    .transaction-danger-zone { color: var(--terracotta); font-size: 9px; }

    .transaction-edit-button:focus-visible,
    .transaction-delete-button:focus-visible {
      outline: 2px solid var(--terracotta);
      outline-offset: 3px;
    }

    .transaction-delete-button:disabled {
      cursor: not-allowed;
      opacity: 0.55;
    }

    .journal-module {
      scroll-margin-top: 20px;
    }

    .journal-intro {
      max-width: 70ch;
      margin: 21px 0 0;
      color: var(--muted);
      font-family: var(--serif);
      font-size: 15px;
    }

    .journal-form {
      display: grid;
      grid-template-columns: 165px minmax(0, 1fr);
      gap: 13px;
      margin-top: 21px;
      padding-top: 19px;
      border-top: 1px solid var(--line-light);
    }

    .journal-field {
      display: grid;
      align-content: start;
      gap: 5px;
    }

    .journal-field label {
      color: var(--muted);
      font-size: 10px;
    }

    .journal-field input,
    .journal-field textarea {
      width: 100%;
      padding: 9px 10px;
      border: 1px solid var(--line);
      border-radius: 7px;
      background: var(--paper);
      color: var(--ink);
      font: inherit;
      font-size: 11px;
    }

    .journal-field input {
      min-height: 36px;
    }

    .journal-field textarea {
      min-height: 96px;
      resize: vertical;
    }

    .journal-field input:focus,
    .journal-field textarea:focus {
      border-color: var(--terracotta);
      outline: 2px solid var(--terracotta-soft);
      outline-offset: 1px;
    }

    .journal-submit {
      grid-column: 2;
      justify-self: start;
      min-height: 34px;
      padding: 0 14px;
    }

    .journal-cancel-button,
    .journal-edit-button,
    .journal-delete-button {
      min-height: 30px;
      padding: 0 10px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-size: 10px;
      cursor: pointer;
    }

    .journal-cancel-button {
      grid-column: 2;
      justify-self: start;
      margin-top: -5px;
    }

    .journal-cancel-button:hover,
    .journal-edit-button:hover {
      border-color: var(--terracotta);
      color: var(--terracotta);
    }

    .journal-cancel-button:disabled,
    .journal-delete-button:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .journal-list {
      display: grid;
      gap: 0;
      margin-top: 21px;
      border-top: 1px solid var(--line-light);
    }

    .journal-entry {
      padding: 14px 0;
      border-bottom: 1px solid var(--line-light);
    }

    .journal-entry-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 14px;
    }

    .journal-entry-head time {
      color: var(--ink);
      font-size: 11px;
      font-weight: 700;
    }

    .journal-entry-head span {
      color: var(--quiet);
      font-family: var(--mono);
      font-size: 9px;
    }

    .journal-entry p {
      margin: 7px 0 0;
      color: var(--muted);
      font-size: 11px;
      white-space: pre-wrap;
    }

    .journal-entry-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: 12px;
    }

    .journal-danger-zone {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 5px 7px 5px 9px;
      border: 1px solid oklch(0.77 0.09 30);
      border-radius: 8px;
      background: oklch(0.97 0.025 35);
    }

    .journal-danger-zone span {
      color: var(--terracotta);
      font-family: var(--mono);
      font-size: 8px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    .journal-delete-button {
      min-height: 25px;
      border-color: var(--terracotta);
      color: var(--terracotta);
      font-size: 9px;
      font-weight: 700;
    }

    .journal-delete-button:hover {
      background: var(--terracotta-soft);
    }

    .lower-grid {
      display: grid;
      grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
      gap: 16px;
    }

    .list {
      display: grid;
      margin-top: 21px;
      border-top: 1px solid var(--line-light);
    }

    .market-row {
      display: grid;
      align-items: start;
      gap: 10px;
      padding: 13px 0;
      border-bottom: 1px solid var(--line-light);
    }

    .market-name strong {
      display: block;
      font-size: 11px;
      font-weight: 650;
    }

    .market-row {
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
    }

    .market-name,
    .market-value {
      display: grid;
      gap: 3px;
    }

    .market-name span {
      color: var(--quiet);
      font-family: var(--mono);
      font-size: 9px;
    }

    .market-value {
      text-align: right;
    }

    .market-value strong {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 500;
    }

    .market-value span {
      color: var(--sky);
      font-family: var(--mono);
      font-size: 9px;
    }

    .footnote {
      margin: 14px 0 0;
      color: var(--quiet);
      font-size: 9px;
      line-height: 1.6;
    }

    .footer {
      display: flex;
      justify-content: space-between;
      gap: 20px;
      padding: 20px 2px 0;
      color: var(--quiet);
      font-size: 9px;
    }

    @media (max-width: 900px) {
      .shell { grid-template-columns: 190px minmax(0, 1fr); }
      .content { padding-right: 30px; padding-left: 30px; }
      .two-column { grid-template-columns: minmax(0, 1fr) minmax(250px, 0.8fr); }
    }

    @media (max-width: 720px) {
      .shell { display: block; }
      .sidebar {
        display: block;
        padding: 16px 18px 12px;
        border-right: 0;
        border-bottom: 1px solid var(--line);
      }
      .sidebar-note,
      .sidebar-footer,
      .nav-label { display: none; }
      .nav {
        display: flex;
        gap: 4px;
        margin-top: 15px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .nav::-webkit-scrollbar { display: none; }
      .nav-link {
        flex: 0 0 auto;
        min-height: 37px;
        padding: 0 10px;
        font-size: 11px;
      }
      .content { padding: 27px 18px 23px; }
      .page-head {
        align-items: flex-start;
        flex-direction: column;
        gap: 12px;
        padding-bottom: 21px;
      }
      .head-meta { text-align: left; }
      .two-column,
      .lower-grid { grid-template-columns: 1fr; }
      .module { padding: 19px; }
      .summary { padding: 21px 19px; }
      .summary-lead,
      .summary-note,
      .summary-details,
      .summary-meta { margin-left: 0; }
      .summary-lead { font-size: 18px; }
      .trade-form { grid-template-columns: 1fr; }
      .initial-holding-row { grid-template-columns: 1fr 1fr; }
      .initial-holding-row .transaction-delete-button { grid-column: 1 / -1; justify-self: start; }
      .journal-form { grid-template-columns: 1fr; }
      .journal-submit,
      .journal-cancel-button { grid-column: auto; }
      .auth-bar {
        align-items: flex-start;
        flex-direction: column;
      }
      .footer {
        align-items: flex-start;
        flex-direction: column;
        gap: 4px;
      }
    }

    @media (max-width: 430px) {
      h1 { font-size: 28px; }
      .module-head { gap: 9px; }
      .module-title { gap: 8px; }
      .number { width: 23px; height: 23px; flex-basis: 23px; }
      .tag { padding: 0 7px; font-size: 8px; }
      .metric-row {
        align-items: flex-start;
        flex-direction: column;
        gap: 13px;
      }
      .journal-entry-head { align-items: flex-start; flex-direction: column; gap: 3px; }
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        scroll-behavior: auto !important;
        transition-duration: 0.01ms !important;
        animation-duration: 0.01ms !important;
      }
    }
</style>
