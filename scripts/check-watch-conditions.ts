import assert from 'node:assert/strict'
import {
  describeWatchCondition,
  calculateWatchMetrics,
  evaluateWatchCondition,
  normalizeWatchConditionDraft,
  valuesForWatchRules,
  type WatchConditionState,
} from '../app/utils/watch-conditions.ts'

const draft = normalizeWatchConditionDraft({
  market: 'TW',
  symbol: ' 2330 ',
  targetType: 'holding',
  triggerMode: 'crossing',
  frequency: 'periodic',
  rules: [
    { type: 'price', comparator: 'below', threshold: 800 },
    { type: 'percent_change', comparator: 'below', threshold: -3, connector: 'and' },
    { type: 'indicator', indicator: 'rsi14', comparator: 'below', threshold: 30, connector: 'or' },
  ],
})

assert.equal(draft.symbol, '2330')
assert.equal(draft.rules.length, 3)
assert.match(describeWatchCondition(draft), /價格低於 NT\$ 800/)
assert.match(describeWatchCondition(draft), /漲跌幅低於 -3%/)
assert.match(describeWatchCondition(draft), /RSI14 低於 30/)

let state: WatchConditionState = {
  ...draft,
  id: 'watch-1',
  enabled: true,
  evaluationState: 'undetermined',
  lifecycleState: 'active',
  lastValue: null,
  lastObservation: null,
  lastDataDate: null,
  triggeredAt: null,
  endedAt: null,
  viewedAt: null,
  createdAt: '2026-09-13T00:00:00.000Z',
  updatedAt: '2026-09-13T00:00:00.000Z',
}

const first = evaluateWatchCondition(state, {
  values: [810, -1, 40],
  dataDate: '2026-09-12',
  evaluatedAt: '2026-09-12T08:00:00.000Z',
})
assert.equal(first.event, 'none')
assert.equal(first.next.evaluationState, 'undetermined')
state = first.next

const crossed = evaluateWatchCondition(state, {
  values: [790, -4, 45],
  dataDate: '2026-09-13',
  evaluatedAt: '2026-09-13T08:00:00.000Z',
})
assert.equal(crossed.event, 'triggered')
assert.equal(crossed.next.evaluationState, 'attention')

const unavailable = evaluateWatchCondition(crossed.next, {
  values: [null, null, null],
  dataDate: null,
  evaluatedAt: '2026-09-14T08:00:00.000Z',
  available: false,
})
assert.equal(unavailable.next.evaluationState, 'undetermined')

const ended = evaluateWatchCondition(crossed.next, {
  values: [810, -1, 45],
  dataDate: '2026-09-14',
  evaluatedAt: '2026-09-14T08:00:00.000Z',
})
assert.equal(ended.event, 'ended')
const retriggered = evaluateWatchCondition(ended.next, {
  values: [790, -4, 45],
  dataDate: '2026-09-15',
  evaluatedAt: '2026-09-15T08:00:00.000Z',
})
assert.equal(retriggered.event, 'triggered')

const currentlyMetDraft = normalizeWatchConditionDraft({
  market: 'US',
  symbol: 'VOO',
  targetType: 'watching',
  triggerMode: 'currently_met',
  frequency: 'once',
  rules: [{ type: 'percent_change', comparator: 'below', threshold: -3 }],
})
assert.equal(currentlyMetDraft.threshold, -3)
let onceState: WatchConditionState = {
  ...currentlyMetDraft,
  id: 'watch-once',
  enabled: true,
  evaluationState: 'undetermined',
  lifecycleState: 'active',
  lastValue: null,
  lastObservation: null,
  lastDataDate: null,
  triggeredAt: null,
  endedAt: null,
  viewedAt: null,
  createdAt: '2026-09-13T00:00:00.000Z',
  updatedAt: '2026-09-13T00:00:00.000Z',
}
const onceTriggered = evaluateWatchCondition(onceState, {
  values: [-4],
  dataDate: '2026-09-12',
  evaluatedAt: '2026-09-12T08:00:00.000Z',
})
assert.equal(onceTriggered.event, 'triggered')
assert.equal(onceTriggered.next.lifecycleState, 'ended')
onceState = onceTriggered.next
const onceIgnored = evaluateWatchCondition(onceState, {
  values: [-5],
  dataDate: '2026-09-13',
  evaluatedAt: '2026-09-13T08:00:00.000Z',
})
assert.equal(onceIgnored.event, 'none')
assert.equal(onceIgnored.next.lastDataDate, '2026-09-12')

const bars = Array.from({ length: 61 }, (_, index) => {
  const close = 100 + index
  return {
    date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    open: close - 1,
    high: close + 1,
    low: close - 2,
    close,
    volume: 1_000 + index,
  }
})
const metrics = calculateWatchMetrics(bars)
assert.ok(metrics)
assert.ok(metrics.ma20 !== null)
assert.ok(metrics.ma60 !== null)
assert.ok(metrics.percentChange !== null)
assert.deepEqual(valuesForWatchRules([
  { type: 'percent_change', comparator: 'above', threshold: 0 },
  { type: 'indicator', indicator: 'ma60', comparator: 'above', threshold: 0 },
], metrics), [metrics.percentChange, metrics.ma60])

console.log('watch condition checks: ok')
