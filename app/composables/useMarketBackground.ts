import { onMounted, readonly, shallowRef } from 'vue'
import type { MarketBackgroundData } from '../utils/market-background'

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

  async function load(force = false): Promise<void> {
    if (loading.value) return

    loading.value = true
    error.value = ''

    try {
      data.value = await $fetch<MarketBackgroundData>('/api/market-background', {
        query: force ? { refresh: '1' } : undefined,
      })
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
    refresh: () => load(true),
  }
}
