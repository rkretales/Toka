import { CircleAlert, X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { staffProblem } from './problems'

const shown = 'toka:action-alert'

/**
 * Says that a one-tap action on a list (Arrived, Start, Mark contacted, Sold out) did not go
 * through, where the user is: pinned to the bottom of the screen rather than at the top of a page
 * they have scrolled down. It names the thing acted on, uses the app's own words, and leaves focus
 * on the action so it can be tried again; it is announced, and it stays until dismissed or the next
 * action. Only one shows at a time: a newer one replaces any older one. When it would cover the
 * control that has focus, that control is scrolled clear of it (WCAG 2.4.11).
 */
export function ActionAlert({ error, subject, onDismiss }: { error: unknown; subject: string; onDismiss: () => void }) {
  const id = useId()
  const alert = useRef<HTMLDivElement>(null)
  const dismiss = useRef(onDismiss)
  useEffect(() => {
    dismiss.current = onDismiss
  }, [onDismiss])

  useEffect(() => {
    if (!error) return
    window.dispatchEvent(new CustomEvent(shown, { detail: id }))
    const onShown = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) dismiss.current()
    }
    window.addEventListener(shown, onShown)
    // Keep the focused control in sight above the alert.
    const focused = document.activeElement
    const box = alert.current?.getBoundingClientRect()
    if (focused instanceof HTMLElement && focused !== document.body && box && focused.getBoundingClientRect().bottom > box.top - 8) {
      focused.scrollIntoView?.({ block: 'center' })
    }
    return () => window.removeEventListener(shown, onShown)
  }, [error, id])

  if (!error) return null
  return (
    <div ref={alert} role="alert" className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-md items-start gap-2 rounded-md bg-paper p-3 text-s-base shadow-[var(--overlay-shadow)]">
      <CircleAlert size={18} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0 text-error" />
      <p className="min-w-0 flex-1">
        <span className="font-medium">{subject}: </span>
        {staffProblem(error, 'That did not go through. Try again in a moment.')}
      </p>
      <button type="button" aria-label="Dismiss" onClick={onDismiss} className="grid size-8 shrink-0 place-items-center rounded-sm text-muted hover:bg-surface hover:text-ink">
        <X size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  )
}
