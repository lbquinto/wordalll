export const THEMES = ['reddit-light', 'reddit-dark', 'light', 'dark'] as const
export type Theme = (typeof THEMES)[number]
export const THEME_LABELS: Record<Theme, string> = {
  'reddit-light': 'Reddit (light)',
  'reddit-dark': 'Reddit (dark)',
  light: 'Classic (light)',
  dark: 'Classic (dark)',
}

function loadStoredTheme(): Theme | undefined {
  try {
    const stored = localStorage.getItem('theme')
    return (THEMES as readonly string[]).includes(stored ?? '')
      ? (stored as Theme)
      : undefined
  } catch {
    return undefined // private-browsing/blocked storage -- just fall back below
  }
}

const darkMediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
const systemTheme = (): Theme =>
  darkMediaQuery.matches ? 'reddit-dark' : 'reddit-light'

/**
 * Wires a `<select>` element up as the shared theme control: populates its
 * options, applies the stored (or system-following) theme immediately, and
 * persists future picks under the same `localStorage` key every page uses --
 * so a choice made here (splash) or in the game carries over to the other,
 * since both are served from the same origin.
 */
export function initThemeSelect(themeSelect: HTMLSelectElement): void {
  for (const theme of THEMES) {
    const option = document.createElement('option')
    option.value = theme
    option.textContent = THEME_LABELS[theme]
    themeSelect.append(option)
  }

  function setTheme(theme: Theme) {
    document.documentElement.dataset.theme = theme
    themeSelect.value = theme
  }

  const storedTheme = loadStoredTheme()
  // Until the player explicitly picks a theme from the dropdown, keep
  // following the OS/Devvit dark-mode signal live (matching how this
  // behaved before the dropdown existed) -- an explicit pick, by design,
  // then stays fixed rather than continuing to react to that signal.
  let followsSystem = storedTheme === undefined
  setTheme(storedTheme ?? systemTheme())

  darkMediaQuery.addEventListener('change', () => {
    if (followsSystem) setTheme(systemTheme())
  })

  themeSelect.addEventListener('change', () => {
    followsSystem = false
    const theme = themeSelect.value as Theme
    setTheme(theme)
    try {
      localStorage.setItem('theme', theme)
    } catch {
      // per-viewer convenience only; fine if it can't persist
    }
  })
}
