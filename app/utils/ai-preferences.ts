export const aiSummaryLengths = ['off', 'one_line', 'short', 'full'] as const
export type AiSummaryLength = typeof aiSummaryLengths[number]
export type AiSummaryFormat = 'paragraph' | 'bullets'
export type AiPortfolioSummaryLength = 'account' | AiSummaryLength
export type AiPortfolioSummaryFormat = 'account' | AiSummaryFormat

export interface AiPreferences {
  accountLength: AiSummaryLength
  accountFormat: AiSummaryFormat
  portfolioLength: AiPortfolioSummaryLength
  portfolioFormat: AiPortfolioSummaryFormat
  includeJournalNotes: boolean
}

export interface ResolvedPortfolioAiPreferences {
  length: AiSummaryLength
  format: AiSummaryFormat
  includeJournalNotes: boolean
}

export interface AiSummaryDetailRange {
  minItems: number
  maxItems: number
}

export const aiSummaryLengthLabels: Record<AiSummaryLength, string> = {
  off: '關閉 AI 整理',
  one_line: '一句話',
  short: '短版',
  full: '完整',
}

export const aiSummaryFormatLabels: Record<AiSummaryFormat, string> = {
  paragraph: '段落',
  bullets: '條列',
}

export function createDefaultAiPreferences(): AiPreferences {
  return {
    accountLength: 'short',
    accountFormat: 'paragraph',
    portfolioLength: 'account',
    portfolioFormat: 'account',
    includeJournalNotes: false,
  }
}

export function normalizeAiPreferences(value: unknown): AiPreferences {
  const record = isRecord(value) ? value : {}
  const defaults = createDefaultAiPreferences()
  const accountLength = isAiSummaryLength(record.accountLength ?? record.account_summary_level)
    ? record.accountLength ?? record.account_summary_level
    : defaults.accountLength
  const accountFormat = isAiSummaryFormat(record.accountFormat ?? record.account_summary_format)
    ? record.accountFormat ?? record.account_summary_format
    : defaults.accountFormat
  const portfolioLength = isAiPortfolioSummaryLength(record.portfolioLength ?? record.portfolio_summary_level)
    ? record.portfolioLength ?? record.portfolio_summary_level
    : defaults.portfolioLength
  const portfolioFormat = isAiPortfolioSummaryFormat(record.portfolioFormat ?? record.portfolio_summary_format)
    ? record.portfolioFormat ?? record.portfolio_summary_format
    : defaults.portfolioFormat

  return {
    accountLength: accountLength as AiSummaryLength,
    accountFormat: accountFormat as AiSummaryFormat,
    portfolioLength: portfolioLength as AiPortfolioSummaryLength,
    portfolioFormat: portfolioFormat as AiPortfolioSummaryFormat,
    includeJournalNotes: record.includeJournalNotes === true || record.include_journal_notes === true,
  }
}

export function resolvePortfolioAiPreferences(value: unknown): ResolvedPortfolioAiPreferences {
  const preferences = normalizeAiPreferences(value)
  const length = preferences.portfolioLength === 'account'
    ? preferences.accountLength
    : preferences.portfolioLength
  const format = preferences.portfolioFormat === 'account'
    ? preferences.accountFormat
    : preferences.portfolioFormat

  return {
    length,
    format,
    includeJournalNotes: length === 'off' ? false : preferences.includeJournalNotes,
  }
}

export function aiSummaryDetailRange(length: AiSummaryLength): AiSummaryDetailRange {
  if (length === 'full') return { minItems: 4, maxItems: 8 }
  if (length === 'short') return { minItems: 2, maxItems: 4 }
  return { minItems: 0, maxItems: 0 }
}

export function isAiSummaryLength(value: unknown): value is AiSummaryLength {
  return typeof value === 'string' && aiSummaryLengths.includes(value as AiSummaryLength)
}

export function isAiSummaryFormat(value: unknown): value is AiSummaryFormat {
  return value === 'paragraph' || value === 'bullets'
}

function isAiPortfolioSummaryLength(value: unknown): value is AiPortfolioSummaryLength {
  return value === 'account' || isAiSummaryLength(value)
}

function isAiPortfolioSummaryFormat(value: unknown): value is AiPortfolioSummaryFormat {
  return value === 'account' || isAiSummaryFormat(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
