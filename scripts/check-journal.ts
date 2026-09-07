import assert from 'node:assert/strict'
import { normalizeJournalSummary } from '../server/utils/journal-summary.ts'

assert.equal(normalizeJournalSummary('今天觀察到下跌時容易焦慮。\n之後先停下來看資料。'), '今天觀察到下跌時容易焦慮。')
assert.equal(normalizeJournalSummary('  - 先記錄，再決定  '), '先記錄，再決定')
assert.throws(() => normalizeJournalSummary(''), /長度無效/)
assert.throws(() => normalizeJournalSummary('x'.repeat(241)), /長度無效/)

console.log('journal summary rules: ok')
