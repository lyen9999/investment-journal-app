import assert from 'node:assert/strict'
import {
  createDefaultLayouts,
  moveLayoutModule,
  normalizeLayoutName,
  normalizeLayoutConfig,
  parseSavedLayoutRow,
  setLayoutVisibility,
  setLayoutWidth,
} from '../app/utils/layouts.ts'

const presets = createDefaultLayouts()
assert.equal(presets.length, 3)
assert.deepEqual(presets.map((layout) => layout.id), ['overview', 'focus', 'record'])
assert.ok(presets.every((layout) => layout.config.visible.length <= 6))
assert.ok(presets.every((layout) => layout.config.visible.includes('summary')))

const base = presets[0].config
const moved = moveLayoutModule(base, 'market', 1)
assert.equal(moved.order.indexOf('market'), base.order.indexOf('market') + 1)

const hidden = setLayoutVisibility(base, 'goals', false)
assert.equal(hidden.visible.includes('goals'), false)
const shown = setLayoutVisibility(hidden, 'goals', true)
assert.equal(shown.visible.includes('goals'), true)
assert.equal(setLayoutVisibility({ ...base, visible: ['summary'] }, 'summary', false).visible.length, 1)

// Turning a 7th module on while 6 are already visible must be a no-op (not silently truncate a
// different, already-visible module) — the caller (handleLayoutToggle in app.vue) relies on this to
// detect "at cap" and surface a message instead of letting the checkbox flip back with no explanation.
const atCap = { ...base, visible: base.order.slice(0, 6) }
const hiddenKey = base.order.find((key) => !atCap.visible.includes(key))!
const stillAtCap = setLayoutVisibility(atCap, hiddenKey, true)
assert.equal(stillAtCap.visible.includes(hiddenKey), false)
assert.deepEqual(stillAtCap.visible, atCap.visible)

const narrow = setLayoutWidth(base, 'portfolio', 'half')
assert.equal(narrow.widths.portfolio, 'half')

const normalized = normalizeLayoutConfig({
  order: ['market', 'market', 'unknown'],
  visible: ['market', 'goals', 'attention', 'news', 'notes', 'snapshots', 'transactions'],
  widths: { market: 'half', goals: 'invalid' },
})
assert.ok(normalized)
assert.equal(new Set(normalized.order).size, normalized.order.length)
assert.equal(normalized.visible.length, 6)
assert.equal(normalized.visible.includes('summary'), false)
assert.equal(normalized.widths.market, 'half')
assert.equal(normalized.widths.goals, 'full')
assert.equal(normalizeLayoutName('  週末回看  '), '週末回看')
assert.throws(() => normalizeLayoutName(''), /1～60/)
assert.equal(parseSavedLayoutRow({ id: 'layout-1', name: '我的版面', updated_at: '2026-09-11T00:00:00.000Z', layout: base })?.kind, 'saved')
assert.equal(parseSavedLayoutRow({ id: 'local-layout-1', name: '本機版面', updatedAt: '2026-09-11T00:00:00.000Z', layout: base })?.kind, 'saved')
assert.equal(parseSavedLayoutRow({ id: 'layout-1', name: '', updated_at: '2026-09-11T00:00:00.000Z', layout: base }), null)

console.log('layout checks: ok')
