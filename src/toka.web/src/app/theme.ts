export type Theme = 'light' | 'dark'

const storageKey = 'toka.theme'

export function currentTheme(): Theme {
  const chosen = document.documentElement.dataset.theme
  if (chosen === 'light' || chosen === 'dark') return chosen
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** Points the browser bar's colour (the theme-color metas in index.html) at the chosen theme. */
function applyThemeColor(theme: Theme) {
  document.querySelectorAll<HTMLMetaElement>('meta[data-theme-color]').forEach((meta) => {
    meta.media = meta.dataset.themeColor === theme ? 'all' : 'not all'
  })
}

/**
 * Applies a theme the visitor chose earlier. Called once before the first render; index.html does
 * the same before the first paint, so this only matters where that script did not run.
 */
export function applyStoredTheme() {
  try {
    const stored = localStorage.getItem(storageKey)
    if (stored === 'light' || stored === 'dark') {
      document.documentElement.dataset.theme = stored
      applyThemeColor(stored)
    }
  } catch {
    // Storage blocked: follow the system setting.
  }
}

/** Overrides the system light/dark setting; remembered on this device when storage allows. */
export function rememberTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  applyThemeColor(theme)
  try {
    localStorage.setItem(storageKey, theme)
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
}
