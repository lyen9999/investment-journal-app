import assert from 'node:assert/strict'
import {
  aiSummaryDetailRange,
  createDefaultAiPreferences,
  normalizeAiPreferences,
  resolvePortfolioAiPreferences,
} from '../app/utils/ai-preferences.ts'

const defaults = createDefaultAiPreferences()
assert.deepEqual(defaults, {
  accountLength: 'short',
  accountFormat: 'paragraph',
  portfolioLength: 'account',
  portfolioFormat: 'account',
  includeJournalNotes: false,
})

assert.deepEqual(
  normalizeAiPreferences({
    account_summary_level: 'full',
    account_summary_format: 'bullets',
    portfolio_summary_level: 'one_line',
    portfolio_summary_format: 'paragraph',
    include_journal_notes: true,
  }),
  {
    accountLength: 'full',
    accountFormat: 'bullets',
    portfolioLength: 'one_line',
    portfolioFormat: 'paragraph',
    includeJournalNotes: true,
  },
)

assert.deepEqual(
  resolvePortfolioAiPreferences(normalizeAiPreferences({ accountLength: 'off' })),
  { length: 'off', format: 'paragraph', includeJournalNotes: false },
)

assert.deepEqual(
  resolvePortfolioAiPreferences({
    accountLength: 'short',
    accountFormat: 'paragraph',
    portfolioLength: 'full',
    portfolioFormat: 'bullets',
    includeJournalNotes: true,
  }),
  { length: 'full', format: 'bullets', includeJournalNotes: true },
)

assert.deepEqual(aiSummaryDetailRange('one_line'), { minItems: 0, maxItems: 0 })
assert.deepEqual(aiSummaryDetailRange('short'), { minItems: 2, maxItems: 4 })
assert.deepEqual(aiSummaryDetailRange('full'), { minItems: 4, maxItems: 8 })

console.log('AI preference checks: ok')
