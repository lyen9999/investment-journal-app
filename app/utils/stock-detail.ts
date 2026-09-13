import type { Market, TransactionRecord } from './portfolio.ts'

export interface StockSelection {
  market: Market
  symbol: string
}

export interface JournalEntry {
  id: string
  entryDate: string
  content: string
  aiSummary: string | null
  market: Market | null
  symbol: string | null
  createdAt: string
  updatedAt: string
}

export interface StockQuote {
  price: number
  dataDate: string
  source: string
  sourceKey?: string
  fetchedAt: string
}

const stockSymbolPattern = /^[A-Z0-9.-]{1,20}$/u

export function normalizeStockSelection(market: unknown, symbol: unknown): StockSelection | null {
  const normalizedMarket = typeof market === 'string' ? market.trim().toUpperCase() : ''
  const normalizedSymbol = typeof symbol === 'string' ? symbol.trim().toUpperCase() : ''
  if ((normalizedMarket !== 'TW' && normalizedMarket !== 'US') || !stockSymbolPattern.test(normalizedSymbol)) return null
  return { market: normalizedMarket, symbol: normalizedSymbol }
}

export function stockSelectionFromPath(path: string): StockSelection | null {
  const parts = path.split('/').filter(Boolean)
  if (parts.length !== 3 || parts[0] !== 'stock') return null
  try {
    return normalizeStockSelection(parts[1], decodeURIComponent(parts[2]))
  } catch {
    return null
  }
}

export function stockDetailPath(selection: StockSelection): string {
  return `/stock/${selection.market}/${encodeURIComponent(selection.symbol)}`
}

export function filterJournalEntriesForStock(entries: JournalEntry[], selection: StockSelection): JournalEntry[] {
  return entries.filter((entry) => entry.market === selection.market && entry.symbol === selection.symbol)
}

export function filterTransactionsForStock(transactions: TransactionRecord[], selection: StockSelection): TransactionRecord[] {
  return transactions.filter((transaction) =>
    transaction.status !== 'superseded'
    && transaction.market === selection.market
    && transaction.symbol === selection.symbol,
  )
}
