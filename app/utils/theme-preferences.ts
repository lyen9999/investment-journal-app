export const themePreferences = ['light', 'dark', 'system'] as const
export type ThemePreference = typeof themePreferences[number]

export const themePreferenceLabels: Record<ThemePreference, string> = {
  light: '淺色',
  dark: '深色',
  system: '依照裝置系統',
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && themePreferences.includes(value as ThemePreference)
}

export function createDefaultThemePreference(): ThemePreference {
  return 'system'
}

export function normalizeThemePreference(value: unknown): ThemePreference {
  if (isThemePreference(value)) return value
  if (isRecord(value)) {
    const raw = value.themePreference ?? value.theme_preference
    if (isThemePreference(raw)) return raw
  }
  return createDefaultThemePreference()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
