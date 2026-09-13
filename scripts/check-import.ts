import assert from 'node:assert/strict'
import { buildExportBundle } from '../app/utils/data-export.ts'
import { parseImportBackup } from '../app/utils/data-import.ts'

const userId = '00000000-0000-4000-8000-000000000001'
const now = new Date('2026-09-11T01:00:00.000Z')
const backup = buildExportBundle({
  userId,
  portfolio: {
    id: '00000000-0000-4000-8000-000000000010',
    display_currency: 'TWD',
    state: { holdings: [], cash: { TWD: 500, USD: 0 } },
    initial_state: { holdings: [], cash: { TWD: 1000, USD: 0 } },
    initial_date: '2026-09-01',
    ledger_version: 2,
    initial_version: 1,
  },
  trades: [{
    id: '00000000-0000-4000-8000-000000000011',
    portfolio_id: '00000000-0000-4000-8000-000000000010',
    user_id: userId,
    side: 'buy',
    market: 'TW',
    symbol: '2330',
    quantity: '1',
    price: '500',
    fee: '12.5',
    tax: '0',
    currency: 'TWD',
    occurred_at: '2026-09-10T01:00:00.000Z',
    created_at: '2026-09-10T01:00:00.000Z',
    transaction_group_id: '00000000-0000-4000-8000-000000000012',
    version: 1,
    status: 'active',
    previous_version_id: null,
    voided_at: null,
    void_reason: null,
  }],
  cashDividends: [{
    id: '00000000-0000-4000-8000-000000000015',
    portfolio_id: '00000000-0000-4000-8000-000000000010',
    user_id: userId,
    market: 'TW',
    symbol: '2330',
    amount: '100',
    currency: 'TWD',
    occurred_at: '2026-09-09T01:00:00.000Z',
    created_at: '2026-09-09T01:00:00.000Z',
    transaction_group_id: '00000000-0000-4000-8000-000000000016',
    version: 1,
    status: 'active',
    previous_version_id: null,
    voided_at: null,
    void_reason: null,
  }],
  corporateEvents: [{
    id: '00000000-0000-4000-8000-000000000017',
    portfolio_id: '00000000-0000-4000-8000-000000000010',
    user_id: userId,
    event_type: 'split',
    market: 'TW',
    symbol: '2330',
    share_ratio: '2',
    cash_amount: '0',
    currency: 'TWD',
    effective_at: '2026-09-10T02:00:00.000Z',
    created_at: '2026-09-10T02:00:00.000Z',
    transaction_group_id: '00000000-0000-4000-8000-000000000018',
    version: 1,
    status: 'active',
    previous_version_id: null,
    voided_at: null,
    void_reason: null,
  }],
  portfolioBaselineVersions: [{
    id: '00000000-0000-4000-8000-000000000013',
    portfolio_id: '00000000-0000-4000-8000-000000000010',
    user_id: userId,
    version: 1,
    state: { holdings: [], cash: { TWD: 1000, USD: 0 } },
    initial_date: '2026-09-01',
    created_at: '2026-09-10T00:00:00.000Z',
  }],
  portfolioLedgerSnapshots: [{
    id: '00000000-0000-4000-8000-000000000014',
    portfolio_id: '00000000-0000-4000-8000-000000000010',
    user_id: userId,
    ledger_version: 2,
    baseline_version: 1,
    event_type: 'trade_created',
    trade_id: '00000000-0000-4000-8000-000000000011',
    state: { holdings: [{ market: 'TW', symbol: '2330', quantity: 1, averageCost: 500, currency: 'TWD' }], cash: { TWD: 500, USD: 0 } },
    created_at: '2026-09-10T01:00:00.000Z',
  }],
  goals: [],
  watchConditions: [],
  dailyAssetSnapshots: [],
  dailyDataStatus: [],
  dailyAiConclusions: [],
  journalEntries: [{
    id: '00000000-0000-4000-8000-000000000019',
    entry_date: '2026-09-10',
    content: '記下 2330 的觀察。',
    ai_summary: null,
    market: 'TW',
    symbol: '2330',
    created_at: '2026-09-10T03:00:00.000Z',
    updated_at: '2026-09-10T03:00:00.000Z',
  }],
}, '2026-09-11T01:00:00.000Z')

const parsed = parseImportBackup(backup, userId, now)
assert.equal(parsed.preview.tradeCount, 1)
assert.equal(parsed.preview.activeTradeCount, 1)
assert.equal(parsed.preview.cashDividendCount, 1)
assert.equal(parsed.preview.corporateEventCount, 1)
assert.equal(parsed.preview.baselineVersionCount, 1)
assert.equal(parsed.preview.ledgerSnapshotCount, 1)
assert.equal(parsed.preview.journalCount, 1)

const invalidCost = structuredClone(backup)
invalidCost.data.trades[0].fee = '-1'
assert.throws(() => parseImportBackup(invalidCost, userId, now), /交易手續費不可小於 0/)

const invalidDividend = structuredClone(backup)
invalidDividend.data.cashDividends[0].amount = '0'
assert.throws(() => parseImportBackup(invalidDividend, userId, now), /現金股利金額必須大於 0/)

const invalidJournalTarget = structuredClone(backup)
invalidJournalTarget.data.journalEntries[0].symbol = null
assert.throws(() => parseImportBackup(invalidJournalTarget, userId, now), /投資筆記關聯標的無效/)

const legacyBackup = structuredClone(backup)
delete legacyBackup.data.cashDividends
assert.equal(parseImportBackup(legacyBackup, userId, now).preview.cashDividendCount, 0)

const wrongOwner = structuredClone(backup)
wrongOwner.userId = '00000000-0000-4000-8000-000000000002'
assert.throws(() => parseImportBackup(wrongOwner, userId, now), /不是目前帳號產生/)

const invalidReplay = structuredClone(backup)
invalidReplay.data.trades[0].side = 'sell'
assert.throws(() => parseImportBackup(invalidReplay, userId, now), /交易資料無法重算/)

const invalidFormat = structuredClone(backup)
invalidFormat.format = 'other'
assert.throws(() => parseImportBackup(invalidFormat, userId, now), /備份格式無法辨識/)

const futureInitialDate = structuredClone(backup)
futureInitialDate.data.portfolio.initial_date = '2026-09-12'
assert.throws(() => parseImportBackup(futureInitialDate, userId, now), /起算日期不能晚於今天/)

const legacyPreBaselineTrade = structuredClone(backup)
delete legacyPreBaselineTrade.data.portfolio.initial_date
delete legacyPreBaselineTrade.data.portfolioBaselineVersions[0].initial_date
legacyPreBaselineTrade.data.trades[0].side = 'sell'
legacyPreBaselineTrade.data.trades[0].occurred_at = '2026-08-31T01:00:00.000Z'
assert.doesNotThrow(() => parseImportBackup(legacyPreBaselineTrade, userId, now))

console.log('data import checks: ok')
