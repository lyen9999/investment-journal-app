export const quoteSourceKeysByMarket = {
  TW: ['fugle', 'finmind', 'yahoo', 'twse'],
  US: ['yahoo', 'alphaVantage', 'fred'],
} as const

export type QuoteMarket = keyof typeof quoteSourceKeysByMarket
export type QuoteSourceKey = typeof quoteSourceKeysByMarket[QuoteMarket][number]

export interface QuoteSourcePreferences {
  TW: QuoteSourceKey[]
  US: QuoteSourceKey[]
}

export const quoteSourceLabels: Record<QuoteSourceKey, string> = {
  fugle: 'Fugle',
  finmind: 'FinMind',
  yahoo: 'Yahoo Finance（yfinance）',
  twse: '臺灣證交所 OpenAPI',
  alphaVantage: 'Alpha Vantage',
  fred: 'FRED',
}

export function createDefaultQuoteSourcePreferences(): QuoteSourcePreferences {
  return {
    TW: [...quoteSourceKeysByMarket.TW],
    US: [...quoteSourceKeysByMarket.US],
  }
}

export function normalizeQuoteSourceOrder(market: QuoteMarket, value: unknown): QuoteSourceKey[] {
  const allowed = quoteSourceKeysByMarket[market] as readonly QuoteSourceKey[]
  const requested = Array.isArray(value) ? value : []
  const selected = requested.filter((item): item is QuoteSourceKey =>
    typeof item === 'string' && allowed.includes(item as QuoteSourceKey),
  ).filter((item, index, items) => items.indexOf(item) === index)

  return [...selected, ...allowed.filter((item) => !selected.includes(item))]
}

export function normalizeQuoteSourcePreferences(value: unknown): QuoteSourcePreferences {
  const record = isRecord(value) ? value : {}
  return {
    TW: normalizeQuoteSourceOrder('TW', record.TW ?? record.tw_source_order),
    US: normalizeQuoteSourceOrder('US', record.US ?? record.us_source_order),
  }
}

export function sourceOrderForMarket(
  market: QuoteMarket,
  preferences: Partial<QuoteSourcePreferences> | null | undefined,
): QuoteSourceKey[] {
  return normalizeQuoteSourceOrder(market, preferences?.[market])
}

export function quoteSourceLabel(value: unknown): string {
  return isQuoteSourceKey(value) ? quoteSourceLabels[value] : '未知來源'
}

export function isQuoteSourceKey(value: unknown): value is QuoteSourceKey {
  return typeof value === 'string' && Object.hasOwn(quoteSourceLabels, value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
