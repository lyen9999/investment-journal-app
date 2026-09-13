import { isUuid } from './account.ts'

export type TodayConclusionSourceType = 'portfolio' | 'journal_note'

export interface TodayConclusionSourceRef {
  sourceType: TodayConclusionSourceType
  sourceId: string
  displayLabel: string
}

export interface TodayConclusionDetail {
  text: string
  sourceRefs: TodayConclusionSourceRef[]
}

export interface TodayConclusionSourceCatalogEntry {
  id: string
  ref: TodayConclusionSourceRef
}

interface TodayConclusionSourceCatalogInput {
  holdings: Array<{
    market: 'TW' | 'US'
    symbol: string
  }>
  journalEntries?: Array<{
    id: string
    entryDate: string
  }>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function holdingSymbol(value: string): string | null {
  const symbol = value.trim().toUpperCase()
  return /^[A-Z0-9._-]{1,20}$/u.test(symbol) ? symbol : null
}

function sourceIdForHolding(market: 'TW' | 'US', symbol: string): string {
  return `holding:${market}:${symbol}`
}

function isValidSourceId(sourceType: TodayConclusionSourceType, sourceId: string): boolean {
  if (sourceType === 'journal_note') return isUuid(sourceId)
  return sourceId === 'portfolio-details'
    || sourceId === 'portfolio-cash-details'
    || /^holding:(TW|US):[A-Z0-9._-]{1,20}$/u.test(sourceId)
}

export function buildTodayConclusionSourceCatalog(
  context: TodayConclusionSourceCatalogInput,
): TodayConclusionSourceCatalogEntry[] {
  const sources: TodayConclusionSourceCatalogEntry[] = [
    {
      id: 'portfolio',
      ref: { sourceType: 'portfolio', sourceId: 'portfolio-details', displayLabel: '投資配置明細' },
    },
    {
      id: 'cash',
      ref: { sourceType: 'portfolio', sourceId: 'portfolio-cash-details', displayLabel: '可用現金明細' },
    },
  ]
  const holdingIds = new Set<string>()

  for (const holding of context.holdings) {
    const symbol = holdingSymbol(holding.symbol)
    if (!symbol) continue
    const id = sourceIdForHolding(holding.market, symbol)
    if (holdingIds.has(id)) continue
    holdingIds.add(id)
    sources.push({
      id,
      ref: {
        sourceType: 'portfolio',
        sourceId: id,
        displayLabel: `${symbol} 持股明細`,
      },
    })
  }

  for (const entry of context.journalEntries ?? []) {
    if (!isUuid(entry.id)) continue
    sources.push({
      id: `journal:${entry.id}`,
      ref: {
        sourceType: 'journal_note',
        sourceId: entry.id,
        displayLabel: `${entry.entryDate} 投資筆記`,
      },
    })
  }

  return sources
}

export function normalizeTodayConclusionDetails(
  value: unknown,
  sources: TodayConclusionSourceCatalogEntry[],
): TodayConclusionDetail[] {
  if (!Array.isArray(value)) throw new Error('Gemini 回傳的 AI 重點格式無效')

  const sourceMap = new Map(sources.map((source) => [source.id, source.ref]))
  return value.map((item) => {
    if (!isRecord(item) || typeof item.text !== 'string' || !item.text.trim()) {
      throw new Error('Gemini 回傳的 AI 重點格式無效')
    }

    const sourceIds = item.sourceIds ?? item.source_ids
    if (!Array.isArray(sourceIds) || sourceIds.length < 1 || sourceIds.length > 3) {
      throw new Error('Gemini 回傳的 AI 重點缺少可追溯來源')
    }

    const refs: TodayConclusionSourceRef[] = []
    for (const value of sourceIds) {
      if (typeof value !== 'string') throw new Error('Gemini 回傳的 AI 重點來源格式無效')
      const ref = sourceMap.get(value.trim())
      if (!ref || !isValidSourceId(ref.sourceType, ref.sourceId)) {
        throw new Error('Gemini 回傳的 AI 重點包含未知資料來源')
      }
      if (!refs.some((item) => item.sourceType === ref.sourceType && item.sourceId === ref.sourceId)) {
        refs.push(ref)
      }
    }
    if (refs.length < 1) throw new Error('Gemini 回傳的 AI 重點缺少可追溯來源')

    return {
      text: item.text.trim(),
      sourceRefs: refs,
    }
  })
}

export function parseTodayConclusionDetails(value: unknown): TodayConclusionDetail[] {
  if (!Array.isArray(value)) throw new Error('每日 AI 結論細節格式無效')

  return value.slice(0, 8).map((item) => {
    if (typeof item === 'string') {
      const text = item.trim()
      if (!text) throw new Error('每日 AI 結論細節格式無效')
      return { text, sourceRefs: [] }
    }

    if (!isRecord(item) || typeof item.text !== 'string' || !item.text.trim()) {
      throw new Error('每日 AI 結論細節格式無效')
    }
    const rawRefs = item.sourceRefs ?? item.source_refs
    if (!Array.isArray(rawRefs) || rawRefs.length < 1 || rawRefs.length > 3) {
      throw new Error('每日 AI 結論細節缺少可追溯來源')
    }

    const refs: TodayConclusionSourceRef[] = []
    for (const value of rawRefs) {
      if (!isRecord(value)) throw new Error('每日 AI 結論來源格式無效')
      const sourceType = value.sourceType ?? value.source_type
      const sourceId = value.sourceId ?? value.source_id
      const displayLabel = value.displayLabel ?? value.display_label
      if (
        (sourceType !== 'portfolio' && sourceType !== 'journal_note')
        || typeof sourceId !== 'string'
        || typeof displayLabel !== 'string'
        || !displayLabel.trim()
        || displayLabel.trim().length > 120
        || !isValidSourceId(sourceType, sourceId.trim())
      ) {
        throw new Error('每日 AI 結論來源格式無效')
      }

      const ref = {
        sourceType,
        sourceId: sourceId.trim(),
        displayLabel: displayLabel.trim(),
      } satisfies TodayConclusionSourceRef
      if (!refs.some((item) => item.sourceType === ref.sourceType && item.sourceId === ref.sourceId)) refs.push(ref)
    }
    if (refs.length < 1) throw new Error('每日 AI 結論細節缺少可追溯來源')

    return {
      text: item.text.trim(),
      sourceRefs: refs,
    }
  })
}
