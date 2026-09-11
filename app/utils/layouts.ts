export const layoutModuleKeys = [
  'summary',
  'news',
  'portfolio',
  'goals',
  'snapshots',
  'transactions',
  'notes',
  'attention',
  'market',
] as const

export type LayoutModuleKey = typeof layoutModuleKeys[number]
export type LayoutWidth = 'full' | 'half'

export interface LayoutConfig {
  order: LayoutModuleKey[]
  visible: LayoutModuleKey[]
  widths: Record<LayoutModuleKey, LayoutWidth>
}

export interface LayoutPreset {
  id: string
  name: string
  description: string
  kind: 'preset'
  config: LayoutConfig
}

export interface SavedLayout {
  id: string
  name: string
  description: string
  kind: 'saved'
  config: LayoutConfig
  updatedAt: string
}

export const layoutStorageKey = 'investment-journal-layouts'
export const legacyLayoutStorageKey = 'investment-journal-module-order'
export const maxVisibleModules = 6

const defaultOrder: LayoutModuleKey[] = [...layoutModuleKeys]

export function createDefaultLayouts(): LayoutPreset[] {
  return [
    {
      id: 'overview',
      name: '概覽',
      description: '先看今天的整理，再看投資與市場背景。',
      kind: 'preset',
      config: createLayoutConfig(
        ['summary', 'portfolio', 'goals', 'attention', 'market', 'snapshots', 'news', 'notes', 'transactions'],
        ['summary', 'portfolio', 'goals', 'attention', 'market', 'snapshots'],
        { portfolio: 'half', goals: 'half', attention: 'half', market: 'half' },
      ),
    },
    {
      id: 'focus',
      name: '安靜閱讀',
      description: '保留結論、快照與市場資料，減少首頁干擾。',
      kind: 'preset',
      config: createLayoutConfig(
        ['summary', 'snapshots', 'market', 'news', 'portfolio', 'goals', 'attention', 'notes', 'transactions'],
        ['summary', 'snapshots', 'market', 'news'],
        { market: 'half', news: 'half' },
      ),
    },
    {
      id: 'record',
      name: '回看紀錄',
      description: '把筆記、交易與生活目標放在前面。',
      kind: 'preset',
      config: createLayoutConfig(
        ['summary', 'notes', 'transactions', 'portfolio', 'goals', 'attention', 'market', 'snapshots', 'news'],
        ['summary', 'notes', 'transactions', 'portfolio', 'goals', 'attention'],
        { portfolio: 'half', goals: 'half', attention: 'half' },
      ),
    },
  ]
}

export function normalizeLayoutConfig(value: unknown): LayoutConfig | null {
  if (!isRecord(value)) return null

  const order = normalizeKeys(value.order)
  const normalizedOrder = [...order, ...defaultOrder.filter((key) => !order.includes(key))]
  const visible = normalizeKeys(value.visible).slice(0, maxVisibleModules)
  const widths = createWidths(value.widths)
  const normalizedVisible = visible.length > 0 ? visible : [normalizedOrder[0]]

  return {
    order: normalizedOrder,
    visible: normalizedVisible,
    widths,
  }
}

export function cloneLayoutConfig(config: LayoutConfig): LayoutConfig {
  return {
    order: [...config.order],
    visible: [...config.visible],
    widths: { ...config.widths },
  }
}

export function moveLayoutModule(config: LayoutConfig, key: LayoutModuleKey, offset: number): LayoutConfig {
  const order = [...config.order]
  const currentIndex = order.indexOf(key)
  if (currentIndex < 0) return cloneLayoutConfig(config)
  const targetIndex = Math.max(0, Math.min(order.length - 1, currentIndex + offset))
  if (targetIndex === currentIndex) return cloneLayoutConfig(config)
  const [moved] = order.splice(currentIndex, 1)
  if (moved) order.splice(targetIndex, 0, moved)
  return { ...cloneLayoutConfig(config), order }
}

export function setLayoutVisibility(config: LayoutConfig, key: LayoutModuleKey, visible: boolean): LayoutConfig {
  const nextVisible = config.visible.filter((item) => item !== key)
  if (visible && nextVisible.length < maxVisibleModules) nextVisible.push(key)
  if (nextVisible.length === 0) nextVisible.push(config.order.find((item) => item !== key) ?? key)
  return { ...cloneLayoutConfig(config), visible: nextVisible.slice(0, maxVisibleModules) }
}

export function setLayoutWidth(config: LayoutConfig, key: LayoutModuleKey, width: LayoutWidth): LayoutConfig {
  return { ...cloneLayoutConfig(config), widths: { ...config.widths, [key]: width } }
}

export function normalizeLayoutName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : ''
  if (name.length < 1 || name.length > 60) throw new Error('版面名稱請填寫 1～60 個字。')
  return name
}

export function parseSavedLayoutRow(value: unknown): SavedLayout | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null
  const updatedAt = typeof value.updated_at === 'string' ? value.updated_at : value.updatedAt
  if (typeof updatedAt !== 'string') return null
  const config = normalizeLayoutConfig(value.layout)
  if (!config) return null
  try {
    return {
      id: value.id,
      name: normalizeLayoutName(value.name),
      description: '我的保存版面',
      kind: 'saved',
      config,
      updatedAt,
    }
  } catch {
    return null
  }
}

export function createLayoutConfig(
  order: LayoutModuleKey[],
  visible: LayoutModuleKey[],
  widths: Partial<Record<LayoutModuleKey, LayoutWidth>> = {},
): LayoutConfig {
  const fallbackWidths = createWidths(widths)
  return {
    order: [...order],
    visible: [...visible],
    widths: fallbackWidths,
  }
}

function normalizeKeys(value: unknown): LayoutModuleKey[] {
  if (!Array.isArray(value)) return []
  return value.filter(isLayoutModuleKey).filter((key, index, keys) => keys.indexOf(key) === index)
}

function createWidths(value: unknown): Record<LayoutModuleKey, LayoutWidth> {
  const source = isRecord(value) ? value : {}
  return Object.fromEntries(layoutModuleKeys.map((key) => [key, source[key] === 'half' ? 'half' : 'full'])) as Record<LayoutModuleKey, LayoutWidth>
}

function isLayoutModuleKey(value: unknown): value is LayoutModuleKey {
  return typeof value === 'string' && (layoutModuleKeys as readonly string[]).includes(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
