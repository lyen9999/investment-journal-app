import assert from 'node:assert/strict'
import {
  createDefaultThemePreference,
  isThemePreference,
  normalizeThemePreference,
  themePreferenceLabels,
  themePreferences,
} from '../app/utils/theme-preferences.ts'

assert.equal(createDefaultThemePreference(), 'system')

assert.equal(normalizeThemePreference('light'), 'light')
assert.equal(normalizeThemePreference('dark'), 'dark')
assert.equal(normalizeThemePreference('system'), 'system')
assert.equal(normalizeThemePreference({ theme_preference: 'dark' }), 'dark')
assert.equal(normalizeThemePreference({ themePreference: 'light' }), 'light')
assert.equal(normalizeThemePreference(null), 'system')
assert.equal(normalizeThemePreference(undefined), 'system')
assert.equal(normalizeThemePreference('midnight'), 'system')
assert.equal(normalizeThemePreference({ theme_preference: 'midnight' }), 'system')

assert.equal(isThemePreference('light'), true)
assert.equal(isThemePreference('midnight'), false)
assert.equal(isThemePreference(null), false)

for (const preference of themePreferences) {
  assert.equal(typeof themePreferenceLabels[preference], 'string')
  assert.ok(themePreferenceLabels[preference].length > 0)
}

console.log('Theme preference checks: ok')
