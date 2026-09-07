export function normalizeJournalSummary(value: unknown): string {
  if (typeof value !== 'string') throw new Error('AI 筆記摘要格式無效')

  const summary = value
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/^[-•]\s*/u, '')

  const firstSentence = summary.split(/(?<=[。！？!?])\s*/u)[0]?.trim() ?? ''
  if (firstSentence.length < 1 || firstSentence.length > 240) {
    throw new Error('AI 筆記摘要長度無效')
  }

  return firstSentence
}
