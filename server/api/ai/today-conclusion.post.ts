import { createError, readBody } from 'h3'
import { normalizeAiPreferences, resolvePortfolioAiPreferences } from '../../../app/utils/ai-preferences'
import { requireAccount } from '../../utils/account-auth'
import { generateTodayConclusion, type TodayConclusionContext } from '../../utils/today-conclusion'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function journalEntryIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((entry): entry is string => typeof entry === 'string' && /^[0-9a-f-]{36}$/i.test(entry))
    .slice(0, 8)
}

export default defineEventHandler(async (event) => {
  const account = await requireAccount(event)
  const config = useRuntimeConfig(event)
  if (!config.geminiApiKey) {
    throw createError({
      statusCode: 503,
      statusMessage: '尚未設定 Gemini API 金鑰',
    })
  }

  const body = await readBody<unknown>(event)
  const summary = isRecord(body) && isRecord(body.summary) ? body.summary : null
  if (!summary) {
    throw createError({
      statusCode: 400,
      statusMessage: '缺少投資組合摘要資料',
    })
  }

  const totalValue = finiteNumber(summary.totalValue)
  const stockAllocation = finiteNumber(summary.stockAllocation)
  const cashAllocation = finiteNumber(summary.cashAllocation)
  const displayCurrency = summary.displayCurrency === 'USD' ? 'USD' : 'TWD'
  const holdings = Array.isArray(summary.holdings)
    ? summary.holdings
        .filter(isRecord)
        .slice(0, 30)
        .map((holding) => ({
          market: holding.market === 'US' ? 'US' : 'TW',
          symbol: typeof holding.symbol === 'string' ? holding.symbol.slice(0, 20) : '',
          marketValue: finiteNumber(holding.marketValue),
          unrealizedPnl: finiteNumber(holding.unrealizedPnl),
          allocation: finiteNumber(holding.allocation),
        }))
        .filter((holding) => holding.symbol && holding.marketValue !== null)
    : []

  if (totalValue === null) {
    throw createError({
      statusCode: 400,
      statusMessage: '投資組合總額格式無效',
    })
  }

  const context: TodayConclusionContext = {
    displayCurrency,
    totalValue,
    stockAllocation,
    cashAllocation,
    holdings,
    quoteUpdatedAt: typeof summary.quoteUpdatedAt === 'string' ? summary.quoteUpdatedAt : null,
  }
  const preferences = normalizeAiPreferences(summary.aiPreferences)
  const resolvedPreferences = resolvePortfolioAiPreferences(preferences)
  if (resolvedPreferences.length === 'off') {
    throw createError({ statusCode: 409, statusMessage: 'AI 今日結論已關閉' })
  }

  if (resolvedPreferences.includeJournalNotes) {
    const ids = journalEntryIds(summary.journalEntryIds)
    if (ids.length > 0) {
      const { data, error } = await account.client
        .from('journal_entries')
        .select('id, entry_date, content')
        .eq('user_id', account.user.id)
        .in('id', ids)
        .order('entry_date', { ascending: false })
      if (error) {
        throw createError({ statusCode: 503, statusMessage: '投資筆記目前讀取不了，AI 今日結論未生成' })
      }
      context.journalEntries = (data ?? []).map((entry) => ({
        id: entry.id,
        entryDate: entry.entry_date,
        content: entry.content,
      }))
    }
  }

  try {
    return await generateTodayConclusion(context, {
      apiKey: config.geminiApiKey,
      model: config.geminiModel || 'gemini-2.5-flash',
      preferences,
    })
  } catch {
    throw createError({
      statusCode: 502,
      statusMessage: 'Gemini 今日結論暫時無法生成',
    })
  }
})
