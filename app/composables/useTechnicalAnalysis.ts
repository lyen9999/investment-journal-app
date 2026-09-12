import { computed, onMounted, readonly, shallowRef, watch } from 'vue'
import {
  aggregateTechnicalBars,
  createDemoTechnicalBars,
  type TechnicalRange,
  type TechnicalSeries,
  type TechnicalSymbol,
  type TechnicalTimeframe,
} from '../utils/technical-analysis'

interface TechnicalAnalysisResponse {
  range: TechnicalRange
  series: TechnicalSeries[]
  failed: string[]
  fetchedAt: string
}

const demoKeys = new Set(['TW:0050', 'TW:2330', 'US:VOO'])
const defaultSymbols: TechnicalSymbol[] = [
  { market: 'TW', symbol: '2330', key: 'TW:2330' },
  { market: 'TW', symbol: '0050', key: 'TW:0050' },
]

export function useTechnicalAnalysis() {
  const selectedSymbols = shallowRef<TechnicalSymbol[]>([...defaultSymbols])
  const range = shallowRef<TechnicalRange>('1y')
  const timeframe = shallowRef<TechnicalTimeframe>('day')
  const rawSeries = shallowRef<TechnicalSeries[]>([])
  const loading = shallowRef(false)
  const error = shallowRef('')
  const failedKeys = shallowRef<string[]>([])
  const fetchedAt = shallowRef('')
  let mounted = false
  let queuedLoad = false

  const selectedKeys = computed(() => selectedSymbols.value.map((item) => item.key))
  const series = computed(() => selectedSymbols.value
    .map((selected) => rawSeries.value.find((item) => item.key === selected.key))
    .filter((item): item is TechnicalSeries => Boolean(item)))
  const chartSeries = computed(() => series.value.map((item) => ({
    ...item,
    bars: aggregateTechnicalBars(item.bars, timeframe.value),
  })))
  const hasDemoData = computed(() => chartSeries.value.some((item) => item.source.startsWith('示範資料')))
  const hasLiveData = computed(() => chartSeries.value.some((item) => !item.source.startsWith('示範資料')))

  function addSymbol(symbol: TechnicalSymbol): boolean {
    if (selectedSymbols.value.some((item) => item.key === symbol.key) || selectedSymbols.value.length >= 3) return false
    selectedSymbols.value = [...selectedSymbols.value, symbol]
    return true
  }

  function removeSymbol(key: string): void {
    if (selectedSymbols.value.length <= 1) return
    selectedSymbols.value = selectedSymbols.value.filter((item) => item.key !== key)
  }

  function setRange(nextRange: TechnicalRange): void {
    range.value = nextRange
  }

  function setTimeframe(nextTimeframe: TechnicalTimeframe): void {
    timeframe.value = nextTimeframe
  }

  async function load(signal?: AbortSignal): Promise<void> {
    if (loading.value) {
      queuedLoad = true
      return
    }
    if (selectedSymbols.value.length === 0) return
    loading.value = true
    error.value = ''

    try {
      const data = await $fetch<TechnicalAnalysisResponse>('/api/technical-analysis', {
        query: {
          symbols: selectedKeys.value.join(','),
          range: range.value,
        },
        signal,
      })
      const serverSeries = data.series ?? []
      const serverKeys = new Set(serverSeries.map((item) => item.key))
      const demos = selectedSymbols.value
        .filter((item) => demoKeys.has(item.key) && !serverKeys.has(item.key))
        .map((item): TechnicalSeries => ({
          key: item.key,
          symbol: item.symbol,
          market: item.market,
          bars: createDemoTechnicalBars(item.symbol, item.market, range.value === '6mo' ? 140 : range.value === '1y' ? 260 : range.value === '3y' ? 780 : 1_300),
          source: '示範資料（非即時行情）',
          dataDate: '示範資料',
        }))
      rawSeries.value = [...serverSeries, ...demos]
      failedKeys.value = data.failed ?? []
      fetchedAt.value = data.fetchedAt ?? ''
      if (failedKeys.value.length > 0 && demos.length < failedKeys.value.length) {
        error.value = '有些標的的歷史資料目前讀不到；已保留可用資料。'
      }
    } catch (requestError) {
      if (signal?.aborted) return
      rawSeries.value = selectedSymbols.value
        .filter((item) => demoKeys.has(item.key))
        .map((item): TechnicalSeries => ({
          key: item.key,
          symbol: item.symbol,
          market: item.market,
          bars: createDemoTechnicalBars(item.symbol, item.market, range.value === '6mo' ? 140 : range.value === '1y' ? 260 : range.value === '3y' ? 780 : 1_300),
          source: '示範資料（非即時行情）',
          dataDate: '示範資料',
        }))
      failedKeys.value = selectedKeys.value.filter((key) => !rawSeries.value.some((item) => item.key === key))
      error.value = rawSeries.value.length > 0
        ? '歷史資料暫時更新不了；目前顯示清楚標示的示範資料。'
        : getErrorMessage(requestError)
    } finally {
      if (!signal?.aborted) {
        loading.value = false
        if (queuedLoad) {
          queuedLoad = false
          void load()
        }
      }
    }
  }

  watch([selectedSymbols, range], () => {
    if (mounted) void load()
  }, { deep: true })

  onMounted(() => {
    mounted = true
    void load()
  })

  return {
    selectedSymbols: readonly(selectedSymbols),
    selectedKeys,
    range: readonly(range),
    timeframe: readonly(timeframe),
    series,
    chartSeries,
    loading: readonly(loading),
    error: readonly(error),
    failedKeys: readonly(failedKeys),
    fetchedAt: readonly(fetchedAt),
    hasDemoData,
    hasLiveData,
    addSymbol,
    removeSymbol,
    setRange,
    setTimeframe,
    reload: () => load(),
  }
}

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
  return '歷史資料目前無法更新，請稍後再試。'
}
