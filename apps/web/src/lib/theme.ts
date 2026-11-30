/**
 * Appearance preference: follow the OS, or force light / dark.
 *
 * The token layer (index.css) resolves every color with light-dark(), driven
 * by `color-scheme`. Forcing a theme is just `<html data-theme="…">`; "system"
 * removes the attribute. Stored per device in localStorage (a display
 * preference, not account data). index.html applies it before first paint.
 */
export type ThemePreference = 'system' | 'light' | 'dark'

export const THEME_STORAGE_KEY = 'frugal.theme'

/** The page background (--bg) per theme, for the browser chrome. */
const THEME_COLORS = { light: '#f6f7f8', dark: '#0b0b0d' } as const

export function getThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') return stored
  } catch {
    // Storage blocked (private mode): fall through to the OS setting.
  }
  return 'system'
}

export function applyThemePreference(preference: ThemePreference): void {
  const root = document.documentElement
  if (preference === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', preference)

  // Keep the browser chrome (PWA title bar, mobile address bar) in step.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const scheme = meta.dataset.scheme as keyof typeof THEME_COLORS | undefined
    if (!scheme) continue
    meta.content = preference === 'system' ? THEME_COLORS[scheme] : THEME_COLORS[preference]
  }
}

export function setThemePreference(preference: ThemePreference): void {
  try {
    if (preference === 'system') localStorage.removeItem(THEME_STORAGE_KEY)
    else localStorage.setItem(THEME_STORAGE_KEY, preference)
  } catch {
    // Not persisted, but still applied for this session.
  }
  applyThemePreference(preference)
}
