import assert from 'node:assert/strict'
import {
  buildExportBundle,
  buildReadableCsv,
  serializeJsonBackup,
} from '../app/utils/data-export.ts'

const bundle = buildExportBundle({
  userId: 'user-1',
  portfolio: {
    id: 'portfolio-1',
    state: {
      holdings: [{ market: 'TW', symbol: '2330', quantity: 10, averageCost: 500, currency: 'TWD' }],
      cash: { TWD: 1000, USD: 20 },
    },
  },
  trades: [
    { id: 'active-trade', market: 'TW', symbol: '2330', side: 'buy', quantity: '10', price: '500', fee: '12.5', tax: '0', currency: 'TWD', status: 'active' },
    { id: 'old-trade', market: 'TW', symbol: 'OLD', side: 'buy', quantity: '1', price: '1', currency: 'TWD', status: 'superseded' },
    { id: 'void-trade', market: 'TW', symbol: 'VOID', side: 'buy', quantity: '1', price: '1', currency: 'TWD', status: 'voided' },
  ],
  cashDividends: [
    { id: 'active-dividend', market: 'TW', symbol: '2330', amount: '100', currency: 'TWD', occurred_at: '2026-09-09T01:00:00Z', status: 'active' },
    { id: 'void-dividend', market: 'TW', symbol: 'VOID', amount: '1', currency: 'TWD', occurred_at: '2026-09-09T01:00:00Z', status: 'voided' },
  ],
  corporateEvents: [
    { id: 'active-event', market: 'TW', symbol: '2330', event_type: 'split', share_ratio: '2', cash_amount: '0', currency: 'TWD', effective_at: '2026-09-08T01:00:00Z', status: 'active' },
    { id: 'void-event', market: 'TW', symbol: 'VOID', event_type: 'split', share_ratio: '2', cash_amount: '0', currency: 'TWD', effective_at: '2026-09-08T01:00:00Z', status: 'voided' },
  ],
  portfolioBaselineVersions: [{ id: 'baseline-1', version: 1 }],
  portfolioLedgerSnapshots: [{ id: 'ledger-1', ledger_version: 1 }],
  goals: [{ id: 'goal-1', name: '旅行', target_amount: 50000, current_amount: 12000, target_date: '2027-01-01' }],
  watchConditions: [
    { id: 'watch-1', market: 'TW', symbol: '2330', lifecycle_state: 'active', enabled: true, condition_type: 'price_below', threshold: 480 },
    { id: 'watch-ended', market: 'TW', symbol: 'ENDED', lifecycle_state: 'ended', enabled: true, condition_type: 'price_below', threshold: 1 },
  ],
  dailyAssetSnapshots: [{ id: 'snapshot-1', snapshot_date: '2026-09-10', total_value: 100000, total_unrealized_pnl: 5000, source: 'daily_batch', created_at: '2026-09-10T08:00:00Z' }],
  dailyDataStatus: [{ id: 'status-1', status_date: '2026-09-10', overall_status: 'success', message: null, updated_at: '2026-09-10T08:01:00Z' }],
  dailyAiConclusions: [{ id: 'conclusion-1', conclusion_date: '2026-09-10', conclusion: '目前沒有明顯變化', details: ['保持觀察'], generated_at: '2026-09-10T08:02:00Z' }],
  journalEntries: [{ id: 'journal-1', entry_date: '2026-09-10', content: '=HYPERLINK("https://example.com")', ai_summary: '先記錄，再決定。', market: 'TW', symbol: '2330', updated_at: '2026-09-10T09:00:00Z' }],
}, '2026-09-11T01:00:00.000Z')

assert.equal(bundle.format, 'investment-journal-backup')
assert.equal(bundle.version, 1)
assert.equal(bundle.exportedAt, '2026-09-11T01:00:00.000Z')
assert.equal(JSON.parse(serializeJsonBackup(bundle)).data.trades.length, 3)

const csv = buildReadableCsv(bundle)
assert.ok(csv.startsWith('\uFEFF"資料類型","市場"'))
assert.match(csv, /有效交易/)
assert.match(csv, /手續費/)
assert.match(csv, /12\.5/)
assert.match(csv, /現金股利/)
assert.match(csv, /100/)
assert.match(csv, /企業事件/)
assert.match(csv, /拆股/)
assert.match(csv, /企業事件生效日/)
assert.doesNotMatch(csv, /OLD|VOID|ENDED/)
assert.match(csv, /旅行/)
assert.match(csv, /每日 AI 結論/)
assert.match(csv, /"投資筆記","台股","2330"/)
assert.match(csv, /"'=HYPERLINK\(\"\"https:\/\/example\.com\"\"\)"/)
assert.match(csv, /2026-09-10/)

console.log('data export checks: ok')
