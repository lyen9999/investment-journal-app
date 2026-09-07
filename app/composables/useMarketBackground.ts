import { computed, onMounted, readonly, shallowRef } from 'vue'
import { getDailyDataFreshness } from '../utils/data-freshness'
import { marketIndicatorKeys, type MarketBackgroundData, type MarketIndicatorKey } from '../utils/market-background'

function getErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const responseError = error as {
      data?: { message?: unknown; statusMessage?: unknown }
      statusMessage?: unknown
    }
    if (typeof responseError.data?.message === 'string') return responseError.data.message
    if (typeof responseError.data?.statusMessage === 'string') return responseError.data.statusMessage
    if (typeof responseError.statusMessage === 'string') return responseError.statusMessage
  }

  return '市場背景資料目前無法更新，請稍後再試。'
}

export function useMarketBackground() {
  const data = shallowRef<MarketBackgroundData | null>(null)
  const loading = shallowRef(false)
  const error = shallowRef('')
  const staleIndicators = computed<MarketIndicatorKey[]>(() => {
    if (!data.value) return []

    return marketIndicatorKeys.filter((key) => {
      const indicator = data.value?.indicators[key]
      return indicator?.status === 'ok' && getDailyDataFreshness(indicator.dataDate, {
        timeZone: key === 'sp500' || key === 'vix' || key === 'nasdaq100' ? 'America/New_York' : 'Asia/Taipei',
      }) === 'stale'
    })
  })
  let automaticRefreshAttempted = false

  async function request(force: boolean): Promise<MarketBackgroundData> {
    return await $fetch<MarketBackgroundData>('/api/market-background', {
      query: force ? { refresh: '1' } : undefined,
    })
  }

  async function load(force = false): Promise<void> {
    if (loading.value) return

    loading.value = true
    error.value = ''

    try {
      data.value = await request(force)
      if (!force && !automaticRefreshAttempted && staleIndicators.value.length > 0) {
        automaticRefreshAttempted = true
        data.value = await request(true)
      }
    } catch (requestError) {
      error.value = getErrorMessage(requestError)
    } finally {
      loading.value = false
    }
  }

  onMounted(() => {
    void load()
  })

  return {
    data: readonly(data),
    loading: readonly(loading),
    error: readonly(error),
    staleIndicators,
    refresh: () => load(true),
  }
}
