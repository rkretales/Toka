import { Moon, Sun } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { currentTheme, rememberTheme, subscribeTheme, type Theme } from './theme'

/**
 * Overrides the system light/dark setting; the choice is remembered on this device.
 *
 * As an icon it is drawn 36px square inside a 44px target (the unseen `before` carries the rest):
 * the icon in `muted` at rest, and under the pointer ink on `surface` inside a `field-edge`, so it
 * is seen to be a button the moment it is approached. As a `row` it is a line of an unfolded
 * navigation panel: its words on the left, the icon on the right.
 */
export function ThemeToggle({ labels, variant = 'icon', className = '' }: { labels: { toLight: string; toDark: string }; variant?: 'icon' | 'row'; className?: string }) {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme)
  const next: Theme = theme === 'dark' ? 'light' : 'dark'
  const label = next === 'light' ? labels.toLight : labels.toDark
  const icon = theme === 'dark' ? <Sun size={18} strokeWidth={1.5} aria-hidden="true" /> : <Moon size={18} strokeWidth={1.5} aria-hidden="true" />

  if (variant === 'row') {
    return (
      <button type="button" onClick={() => rememberTheme(next)} className={`flex w-full items-center justify-between gap-3 py-3 text-left text-muted underline-offset-4 hover:text-ink hover:underline ${className}`}>
        {label}
        {icon}
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={() => rememberTheme(next)}
      aria-label={label}
      className={`relative grid size-9 shrink-0 place-items-center rounded-sm border border-transparent text-muted transition-colors duration-150 ease-[var(--ease-out)] before:absolute before:-inset-1 hover:border-field-edge hover:bg-surface hover:text-ink ${className}`}
    >
      {icon}
    </button>
  )
}
