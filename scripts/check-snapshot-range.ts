import assert from 'node:assert/strict'
import { snapshotDateRange } from '../app/utils/asset-snapshots.ts'

const now = new Date('2026-09-10T16:30:00Z')
assert.deepEqual(snapshotDateRange(30, '', '', now), { start: '2026-08-13', end: '2026-09-11' })
assert.deepEqual(snapshotDateRange(90, '', '', now), { start: '2026-06-14', end: '2026-09-11' })
assert.deepEqual(snapshotDateRange(365, '', '', now), { start: '2025-09-12', end: '2026-09-11' })
assert.deepEqual(snapshotDateRange('custom', '2024-02-29', '2024-02-29', now), { start: '2024-02-29', end: '2024-02-29' })
for (const [start, end] of [['', '2026-09-11'], ['2025-02-29', '2026-09-11'], ['2026-09-11', '2026-09-10'], ['2026-09-11', '2026-09-12']]) {
  assert.throws(() => snapshotDateRange('custom', start, end, now))
}
console.log('Snapshot date range checks passed')
