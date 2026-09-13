import assert from 'node:assert/strict'
import {
  filterJournalEntriesForStock,
  filterTransactionsForStock,
  normalizeStockSelection,
  stockDetailPath,
  stockSelectionFromPath,
  type JournalEntry,
} from '../app/utils/stock-detail.ts'
import type { TransactionRecord } from '../app/utils/portfolio.ts'

const selection = normalizeStockSelection('tw', ' 2330 ')
assert.deepEqual(selection, { market: 'TW', symbol: '2330' })
assert.equal(normalizeStockSelection('TW', 'bad symbol'), null)
assert.equal(normalizeStockSelection('TW', ''), null)
assert.equal(stockDetailPath(selection!), '/stock/TW/2330')
assert.deepEqual(stockSelectionFromPath('/stock/us/voo'), { market: 'US', symbol: 'VOO' })
assert.equal(stockSelectionFromPath('/stock/TW/bad%20symbol'), null)
assert.equal(stockSelectionFromPath('/stock/TW/2330/extra'), null)

const notes: JournalEntry[] = [
  { id: 'note-unlinked', entryDate: '2026-09-13', content: '未指定', aiSummary: null, market: null, symbol: null, createdAt: '2026-09-13T01:00:00.000Z', updatedAt: '2026-09-13T01:00:00.000Z' },
  { id: 'note-2330', entryDate: '2026-09-12', content: '台積電', aiSummary: null, market: 'TW', symbol: '2330', createdAt: '2026-09-12T01:00:00.000Z', updatedAt: '2026-09-12T01:00:00.000Z' },
  { id: 'note-us-2330', entryDate: '2026-09-11', content: '不同市場', aiSummary: null, market: 'US', symbol: '2330', createdAt: '2026-09-11T01:00:00.000Z', updatedAt: '2026-09-11T01:00:00.000Z' },
]
assert.deepEqual(filterJournalEntriesForStock(notes, selection!), ['note-2330'].map((id) => notes.find((note) => note.id === id)))

const transactions: TransactionRecord[] = [
  { id: 'trade-active', side: 'buy', market: 'TW', symbol: '2330', quantity: 1, price: 700, currency: 'TWD', occurredAt: '2026-09-12T01:00:00.000Z', createdAt: '2026-09-12T01:00:00.000Z', status: 'active' },
  { id: 'trade-superseded', side: 'buy', market: 'TW', symbol: '2330', quantity: 1, price: 690, currency: 'TWD', occurredAt: '2026-09-11T01:00:00.000Z', createdAt: '2026-09-11T01:00:00.000Z', status: 'superseded' },
  { id: 'trade-voided', side: 'sell', market: 'TW', symbol: '2330', quantity: 1, price: 710, currency: 'TWD', occurredAt: '2026-09-10T01:00:00.000Z', createdAt: '2026-09-10T01:00:00.000Z', status: 'voided' },
  { id: 'trade-other', side: 'buy', market: 'US', symbol: '2330', quantity: 1, price: 10, currency: 'USD', occurredAt: '2026-09-09T01:00:00.000Z', createdAt: '2026-09-09T01:00:00.000Z', status: 'active' },
]
assert.deepEqual(filterTransactionsForStock(transactions, selection!).map((transaction) => transaction.id), ['trade-active', 'trade-voided'])

console.log('stock detail rules: ok')
