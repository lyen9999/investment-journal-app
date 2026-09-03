import { generateGeminiJson } from './gemini'

export interface TodayConclusionContext {
  displayCurrency: 'TWD' | 'USD'
  totalValue: number
  stockAllocation: number | null
  cashAllocation: number | null
  holdings: Array<{
    market: 'TW' | 'US'
    symbol: string
    marketValue: number
    unrealizedPnl: number | null
    allocation: number | null
  }>
  quoteUpdatedAt: string | null
}

export interface TodayConclusionResult {
  conclusion: string
  details: string[]
  generatedAt: string
}

export async function generateTodayConclusion(
  context: TodayConclusionContext,
  options: { apiKey: string; model: string },
): Promise<TodayConclusionResult> {
  const result = await generateGeminiJson<{
    conclusion?: unknown
    details?: unknown
  }>({
    apiKey: options.apiKey,
    model: options.model,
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
}
