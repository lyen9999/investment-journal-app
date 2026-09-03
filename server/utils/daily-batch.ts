import { holdingKey, type PortfolioState } from '../../app/utils/portfolio.ts'
import { hasCompleteQuoteData, type MarketQuoteResult } from './quotes.ts'

export interface QuoteMaps {
  prices: Record<string, number>
  dataDates: Record<string, string>
  sources: Record<string, string>
}

export interface DailyBatchCounts {
  processed: number
  success: number
  partial: number
  failed: number
}

export function buildQuoteMaps(results: MarketQuoteResult[]): QuoteMaps {
  const prices: Record<string, number> = {}
  const dataDates: Record<string, string> = {}
  const sources: Record<string, string> = {}

  for (const result of results) {
    if (!hasCompleteQuoteData(result)) continue
    prices[result.key] = result.price
    dataDates[result.key] = result.dataDate
    sources[result.key] = result.source
  }

  return { prices, dataDates, sources }
}

export function missingQuoteKeys(
  state: PortfolioState,
  quotes: Map<string, MarketQuoteResult>,
): string[] {
  return state.holdings
    .map((holding) => holdingKey(holding.market, holding.symbol))
    .filter((key) => !hasCompleteQuoteData(quotes.get(key) ?? { key, price: null, dataDate: null }))
}

export function dailyBatchStatus(counts: DailyBatchCounts): 'success' | 'partial' | 'failed' {
  return counts.failed > 0 ? 'failed' : counts.partial > 0 ? 'partial' : 'success'
}
