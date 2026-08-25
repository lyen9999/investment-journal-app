<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, shallowRef } from 'vue'
import type { User } from '@supabase/supabase-js'
import NewsDigest from './components/NewsDigest.vue'
import {
  applyTrade,
  calculatePortfolioSummary,
  emptyPortfolio,
  holdingKey,
  parsePortfolioState,
} from './utils/portfolio'
import { useInvestmentSupabase } from './utils/supabase'
import type {
  Currency,
  Market,
  PortfolioState,
  Trade,
  TradeSide,
} from './utils/portfolio'

interface TransactionRecord extends Trade {
  id: string
  occurredAt: string
}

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
const savingTrade = shallowRef(false)
const isPreviewPortfolio = shallowRef(true)
const portfolio = shallowRef<PortfolioState>(demoPortfolio)
const marketPrices = shallowRef<Record<string, number>>({ ...demoPrices })
const transactions = shallowRef<TransactionRecord[]>([])
const showTradeForm = shallowRef(false)
const tradeError = shallowRef('')
const tradeSuccess = shallowRef('')
const journalEntries = shallowRef<JournalEntry[]>([])
const journalLoading = shallowRef(false)
const journalSaving = shallowRef(false)
const journalError = shallowRef('')
const journalSuccess = shallowRef('')
const editingJournalId = shallowRef<string | null>(null)
const deletingJournalId = shallowRef<string | null>(null)
const todayConclusion = shallowRef<TodayConclusion>({ ...defaultTodayConclusion })
const todayConclusionLoading = shallowRef(false)
const todayConclusionError = shallowRef('')
const newsArticles = shallowRef<NewsArticle[]>([])
const newsSummary = shallowRef<NewsSummary>({ ...defaultNewsSummary })
const newsLoading = shallowRef(false)
const newsError = shallowRef('')
const newsFetchedAt = shallowRef('')
const tradeForm = reactive<{
  side: TradeSide
  market: Market
  symbol: string
  quantity: string
  price: string
}>({
  side: 'buy',
  market: 'TW',
  symbol: '',
  quantity: '',
  price: '',
})
const journalForm = reactive({
  entryDate: '',
  content: '',
})

const formCurrency = computed<Currency>(() =>
  tradeForm.market === 'TW' ? 'TWD' : 'USD',
)

const portfolioSummary = computed(() =>
  calculatePortfolioSummary(portfolio.value, {
    displayCurrency: 'TWD',
    prices: marketPrices.value,
    usdToTwd: 31.6,
  }),
)

const transactionCountLabel = computed(() =>
  transactions.value.length > 0 ? `${transactions.value.length} 筆` : '尚未建立',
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

function resetPreviewState(): void {
  portfolioId.value = null
  isPreviewPortfolio.value = true
  portfolio.value = demoPortfolio
  marketPrices.value = { ...demoPrices }
  transactions.value = []
  quoteLoading.value = false
  quoteError.value = ''
  quoteUpdatedAt.value = ''
  journalEntries.value = []
  journalError.value = ''
  journalSuccess.value = ''
  editingJournalId.value = null
  deletingJournalId.value = null
  journalForm.entryDate = todayInTaipei()
  journalForm.content = ''
  todayConclusion.value = { ...defaultTodayConclusion }
  todayConclusionError.value = ''
  newsArticles.value = []
  newsSummary.value = { ...defaultNewsSummary }
  newsError.value = ''
  newsFetchedAt.value = ''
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

  if (state.holdings.length === 0) {
    marketPrices.value = pricesForPortfolio(state)
    return
  }

  quoteLoading.value = true

  try {
    const symbols = [...new Set(
      state.holdings.map((holding) => holdingKey(holding.market, holding.symbol)),
    )].join(',')
    const data = await $fetch<{
      prices: Record<string, number>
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
    quoteUpdatedAt.value = data.fetchedAt
    if (data.failed.length > 0) {
      quoteError.value = '部分持股的最新價格暫時無法更新，畫面先使用最後可用價格。'
    }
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

async function loadCloudPortfolio(userId: string): Promise<void> {
  if (!supabase) return

  dataLoading.value = true
  authError.value = ''

  try {
    const { data: cloudPortfolio, error: portfolioError } = await supabase
      .from('portfolios')
      .select('id, state')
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
      marketPrices.value = pricesForPortfolio(loadedPortfolio)

      const { data: cloudTrades, error: tradesError } = await supabase
        .from('trades')
        .select('id, side, market, symbol, quantity, price, currency, occurred_at')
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
      }))

      await loadMarketPrices(loadedPortfolio)
    }

    await loadJournalEntries(userId)
    await loadTodayConclusion()
    await loadNewsSummary()
  } catch (error) {
    authError.value = error instanceof Error ? error.message : '無法讀取 Supabase 資料'
  } finally {
    dataLoading.value = false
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

  const { data, error } = await supabase
    .from('portfolios')
    .insert({ user_id: currentUser.value.id, state: emptyPortfolio() })
    .select('id')
    .single()

  if (error) throw error
  portfolioId.value = data.id
  return data.id
}

async function persistTrade(
  trade: Trade,
  nextPortfolio: PortfolioState,
): Promise<TransactionRecord> {
  if (!supabase || !currentUser.value) {
    throw new Error('請先使用 Google 登入')
  }

  const currentPortfolioId = await ensureCloudPortfolio()
  const occurredAt = new Date().toISOString()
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
  if (!data?.id || !data?.occurred_at) {
    throw new Error('Supabase 未回傳交易紀錄')
  }

  return {
    ...trade,
    id: data.id,
    occurredAt: data.occurred_at,
  }
}

function toggleTradeForm(): void {
  showTradeForm.value = !showTradeForm.value
  tradeError.value = ''
  tradeSuccess.value = ''
}

function resetTradeForm(): void {
  tradeForm.side = 'buy'
  tradeForm.market = 'TW'
  tradeForm.symbol = ''
  tradeForm.quantity = ''
  tradeForm.price = ''
}

async function submitTrade(): Promise<void> {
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

  const trade: Trade = {
    side: tradeForm.side,
    market: tradeForm.market,
    symbol: tradeForm.symbol.trim().toUpperCase(),
    quantity: Number(tradeForm.quantity),
    price: Number(tradeForm.price),
    currency: formCurrency.value,
  }

  savingTrade.value = true

  try {
    const nextPortfolio = applyTrade(portfolio.value, trade)
    const priceKey = holdingKey(trade.market, trade.symbol)
    const savedTransaction = await persistTrade(trade, nextPortfolio)

    marketPrices.value = {
      ...marketPrices.value,
      [priceKey]: trade.price,
    }
    isPreviewPortfolio.value = false
    portfolio.value = nextPortfolio
    transactions.value = [savedTransaction, ...transactions.value]
    void (async () => {
      await loadMarketPrices(nextPortfolio)
      await loadTodayConclusion()
      await loadNewsSummary()
    })()
    tradeSuccess.value = `${trade.side === 'buy' ? '買入' : '賣出'} ${trade.symbol} 已記錄`
    resetTradeForm()
    showTradeForm.value = false
  } catch (error) {
    tradeError.value = error instanceof Error ? error.message : '交易無法保存，請檢查輸入內容'
  } finally {
    savingTrade.value = false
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
        <a class="nav-link" href="#goals">生活目標</a>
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
            <p v-else-if="quoteUpdatedAt" class="footnote">行情更新於 {{ formatTransactionDate(quoteUpdatedAt) }}；收市後顯示最近一次可用價格。</p>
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
              <span class="tag">台幣</span>
            </div>

            <div class="goal-main">
              <p class="goal-name">六年後的自住房準備金</p>
              <p class="goal-date">預計 2032.06.30</p>
              <div class="goal-head">
                <span>目前累積進度</span>
                <strong class="goal-percent">34.6%</strong>
              </div>
              <div class="progress" role="progressbar" aria-label="自住房準備金進度 34.6%" aria-valuemin="0" aria-valuemax="100" aria-valuenow="34.6"><span></span></div>
              <div class="goal-values">
                <div><span>累積投入</span><strong>NT$ 1,730,000</strong></div>
                <div><span>目標金額</span><strong>NT$ 5,000,000</strong></div>
              </div>
            </div>
            <p class="goal-note">距離目標尚有 NT$ 3,270,000。這裡只記下目前走到哪裡，不估算達成機率。</p>
          </section>
        </div>

        <section id="transactions" class="module transaction-empty" aria-labelledby="transactions-title">
          <div class="module-head">
            <div class="module-title">
              <span class="number" aria-hidden="true">06</span>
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

          <form v-if="showTradeForm" class="trade-form" @submit.prevent="submitTrade">
            <div class="trade-field">
              <label for="trade-side">交易類型</label>
              <select id="trade-side" v-model="tradeForm.side">
                <option value="buy">買入</option>
                <option value="sell">賣出</option>
              </select>
            </div>
            <div class="trade-field">
              <label for="trade-market">市場</label>
              <select id="trade-market" v-model="tradeForm.market">
                <option value="TW">台股</option>
                <option value="US">美股</option>
              </select>
            </div>
            <div class="trade-field">
              <label for="trade-symbol">股票／ETF 代號</label>
              <input id="trade-symbol" v-model="tradeForm.symbol" type="text" placeholder="例如 2330 或 VOO" autocomplete="off" required>
            </div>
            <div class="trade-field">
              <label for="trade-quantity">股數</label>
              <input id="trade-quantity" v-model="tradeForm.quantity" type="number" min="0.0001" step="0.0001" placeholder="例如 10" required>
            </div>
            <div class="trade-field">
              <label for="trade-price">成交價格（{{ formCurrency }}）</label>
              <input id="trade-price" v-model="tradeForm.price" type="number" min="0.01" step="0.01" placeholder="例如 100" required>
            </div>
            <p v-if="tradeError" class="form-message form-message-error" role="alert">{{ tradeError }}</p>
            <button class="portfolio-button trade-submit" type="submit" :disabled="savingTrade || authLoading || dataLoading">
              {{ savingTrade ? '保存中…' : '保存交易' }}
            </button>
          </form>
          <p v-if="tradeSuccess" class="form-message form-message-success" role="status">{{ tradeSuccess }}</p>

          <div v-if="transactions.length > 0" class="transaction-list">
            <div v-for="transaction in transactions" :key="transaction.id" class="transaction-row">
              <div class="transaction-copy">
                <strong>{{ transaction.side === 'buy' ? '買入' : '賣出' }} · {{ transaction.symbol }}</strong>
                <span>{{ transaction.market === 'TW' ? '台股' : '美股' }} · {{ formatQuantity(transaction.quantity) }} 股 · {{ formatMoney(transaction.price, transaction.currency) }}</span>
              </div>
              <time :datetime="transaction.occurredAt">{{ formatTransactionDate(transaction.occurredAt) }}</time>
            </div>
          </div>
          <p v-else class="transaction-empty-copy">{{ isPreviewPortfolio ? '目前顯示示範資料；登入後新增交易即可開始建立自己的紀錄。' : '目前還沒有交易紀錄，之後新增的買入或賣出會顯示在這裡。' }}</p>
          <p class="footnote">{{ currentUser && !isPreviewPortfolio ? '交易資料已保存到你的雲端帳戶。' : '沒有交易也沒關係，有交易時再記錄即可。' }}</p>
        </section>

        <section id="notes" class="module journal-module" aria-labelledby="notes-title">
          <div class="module-head">
            <div class="module-title">
              <span class="number" aria-hidden="true">07</span>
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
          <section class="module" aria-labelledby="attention-title">
            <div class="module-head">
              <div class="module-title">
                <span class="number" aria-hidden="true">04</span>
                <div>
                  <p class="label">把原因寫清楚</p>
                  <h2 id="attention-title">需要留意</h2>
                </div>
              </div>
              <span class="tag">2 筆</span>
            </div>

            <div class="list">
              <div class="attention-row">
                <span class="attention-dot" aria-hidden="true"></span>
                <div class="attention-copy">
                  <strong>持有中 · 台積電 2330</strong>
                  <p>收盤價 NT$ 982，低於設定的留意價格 NT$ 1,000。</p>
                </div>
                <span class="attention-date attention-date-warm">08.17</span>
              </div>
              <div class="attention-row">
                <span class="attention-dot attention-dot-good" aria-hidden="true"></span>
                <div class="attention-copy">
                  <strong>資料狀態 · 美股市場</strong>
                  <p>最後成功更新 2026.08.15，週末休市，不列為資料過期。</p>
                </div>
                <span class="attention-date">正常</span>
              </div>
            </div>
            <p class="footnote">這裡記錄條件與資料狀態，不替你做風險判斷。</p>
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

    .attention-row,
    .market-row {
      display: grid;
      align-items: start;
      gap: 10px;
      padding: 13px 0;
      border-bottom: 1px solid var(--line-light);
    }

    .attention-row {
      grid-template-columns: 8px minmax(0, 1fr) auto;
    }

    .attention-dot {
      width: 8px;
      height: 8px;
      margin-top: 5px;
      border-radius: 50%;
      background: var(--sun);
    }

    .attention-dot-good { background: var(--leaf); }

    .attention-copy strong,
    .market-name strong {
      display: block;
      font-size: 11px;
      font-weight: 650;
    }

    .attention-copy p {
      margin: 4px 0 0;
      color: var(--muted);
      font-size: 10px;
      line-height: 1.6;
    }

    .attention-date {
      color: var(--quiet);
      font-family: var(--mono);
      font-size: 9px;
      white-space: nowrap;
    }

    .attention-date-warm { color: var(--terracotta); }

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
      .attention-row { grid-template-columns: 8px minmax(0, 1fr); }
      .attention-date { grid-column: 2; }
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
