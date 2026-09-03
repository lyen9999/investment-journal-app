import { createError, readBody } from 'h3'
import { generateTodayConclusion, type TodayConclusionContext } from '../../utils/today-conclusion'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export default defineEventHandler(async (event) => {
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

  try {
    return await generateTodayConclusion(context, {
      apiKey: config.geminiApiKey,
      model: config.geminiModel || 'gemini-2.5-flash',
    })
  } catch {
    throw createError({
      statusCode: 502,
      statusMessage: 'Gemini 今日結論暫時無法生成',
    })
  }
})
