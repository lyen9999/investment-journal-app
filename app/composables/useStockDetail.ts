import { shallowRef, watch, type Ref } from 'vue'
import {
  sourceOrderForMarket,
  type QuoteSourcePreferences,
} from '../utils/quote-sources.ts'
import type { StockQuote, StockSelection } from '../utils/stock-detail.ts'

interface StockQuoteResponse {
  prices?: Record<string, number>
  dataDates?: Record<string, string>
  sources?: Record<string, string>
  sourceKeys?: Record<string, string>
  fetchedAt?: string
}

export function useStockDetail(
  selection: Ref<StockSelection | null>,
  preferences: Ref<QuoteSourcePreferences>,
) {
  const quote = shallowRef<StockQuote | null>(null)
  const loading = shallowRef(Boolean(selection.value))
  const error = shallowRef('')
  let requestId = 0

  async function load(nextSelection: StockSelection | null): Promise<void> {
    const currentRequestId = ++requestId
    if (!nextSelection) {
      quote.value = null
      error.value = ''
      loading.value = false
      return
    }

    loading.value = true
    error.value = ''
    const key = `${nextSelection.market}:${nextSelection.symbol}`

    try {
      const data = await $fetch<StockQuoteResponse>('/api/quotes', {
        query: {
          symbols: key,
          twSources: sourceOrderForMarket('TW', preferences.value).join(','),
          usSources: sourceOrderForMarket('US', preferences.value).join(','),
        },
      })
      const price = data.prices?.[key]
      const dataDate = data.dataDates?.[key]
      const source = data.sources?.[key]
      if (!Number.isFinite(price) || !dataDate || !source) throw new Error('missing quote')
      if (currentRequestId !== requestId) return
      quote.value = {
        price,
        dataDate,
        source,
        sourceKey: data.sourceKeys?.[key],
        fetchedAt: data.fetchedAt ?? new Date().toISOString(),
      }
    } catch {
      if (currentRequestId !== requestId) return
      quote.value = null
      error.value = '這檔標的的行情目前取得不了，請稍後再試。'
    } finally {
      if (currentRequestId === requestId) loading.value = false
    }
  }

  watch(
    [selection, preferences],
    ([nextSelection]) => {
      if (import.meta.client) void load(nextSelection)
    },
    { immediate: true },
  )

  return {
    quote,
    loading,
    error,
    refresh: () => load(selection.value),
  }
}
