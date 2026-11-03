import { Moon, Sun } from 'lucide-react'
import { useState } from 'react'
import { currentTheme, rememberTheme, type Theme } from './theme'

/** Overrides the system light/dark setting; the choice is remembered on this device. */
export function ThemeToggle({ labels }: { labels: { toLight: string; toDark: string } }) {
  const [theme, setTheme] = useState<Theme>(currentTheme)
  const next: Theme = theme === 'dark' ? 'light' : 'dark'

  const toggle = () => {
    rememberTheme(next)
    setTheme(next)
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={next === 'light' ? labels.toLight : labels.toDark}
      className="grid size-8 place-items-center rounded-sm text-muted hover:text-ink"
    >
      {theme === 'dark' ? <Sun size={18} strokeWidth={1.5} aria-hidden="true" /> : <Moon size={18} strokeWidth={1.5} aria-hidden="true" />}
    </button>
  )
}
