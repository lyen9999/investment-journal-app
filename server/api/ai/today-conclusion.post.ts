import { createError, readBody } from 'h3'
import { generateGeminiJson } from '../../utils/gemini'

interface TodayConclusionResult {
  conclusion: string
  details: string[]
}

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

  const context = {
    displayCurrency,
    totalValue,
    stockAllocation,
    cashAllocation,
    holdings,
    quoteUpdatedAt: typeof summary.quoteUpdatedAt === 'string' ? summary.quoteUpdatedAt : null,
  }

  try {
    const result = await generateGeminiJson<TodayConclusionResult>({
      apiKey: config.geminiApiKey,
      model: config.geminiModel || 'gemini-2.5-flash',
      systemInstruction: '你是個人投資日誌的中性整理助手。只根據提供的數字整理，不預測、不鼓勵買賣、不使用誇張語氣。先寫一句日常、清楚的結論，再列出 2 到 4 點資料細節。請使用繁體中文。',
      prompt: `請整理以下今日投資組合資料：\n${JSON.stringify(context)}`,
      schema: {
        type: 'object',
        properties: {
          conclusion: { type: 'string' },
          details: {
            type: 'array',
            items: { type: 'string' },
            minItems: 2,
            maxItems: 4,
          },
        },
        required: ['conclusion', 'details'],
      },
    })

    if (
      !isRecord(result) ||
      typeof result.conclusion !== 'string' ||
      !Array.isArray(result.details) ||
      !result.details.every((detail) => typeof detail === 'string')
    ) {
      throw new Error('Gemini 回傳格式無效')
    }

    return {
      conclusion: result.conclusion,
      details: result.details.slice(0, 4),
      generatedAt: new Date().toISOString(),
    }
  } catch {
    throw createError({
      statusCode: 502,
      statusMessage: 'Gemini 今日結論暫時無法生成',
    })
  }
})
