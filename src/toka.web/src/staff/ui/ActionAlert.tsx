import { CircleAlert, CircleCheck, X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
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
  if (!error) return null
  return (
    <PinnedNote role="alert" onDismiss={onDismiss} icon={<CircleAlert size={18} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0 text-error" />}>
      <span className="font-medium">{subject}: </span>
      {staffProblem(error, 'That did not go through. Try again in a moment.')}
    </PinnedNote>
  )
}

/**
 * Says that what a side panel saved has been saved, once the panel has closed and focus is back on
 * the row: pinned where the user is, like an ActionAlert, and announced politely. It goes by
 * itself after a few seconds (it asks nothing of the user), or on Dismiss, Escape or the next note.
 */
export function SavedNote({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  const dismiss = useRef(onDismiss)
  useEffect(() => {
    dismiss.current = onDismiss
  }, [onDismiss])
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => dismiss.current(), 6000)
    return () => window.clearTimeout(timer)
  }, [message])
  // The live region is always there, so a screen reader hears the message when it arrives.
  return (
    <div role="status">
      {message && (
        <PinnedNote onDismiss={onDismiss} icon={<CircleCheck size={18} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0 text-success" />}>
          {message}
        </PinnedNote>
      )}
    </div>
  )
}

/** The pinned box both share: one at a time, Escape and Dismiss close it, and the focused control is lifted clear. */
function PinnedNote({ role, icon, onDismiss, children }: { role?: 'alert'; icon: ReactNode; onDismiss: () => void; children: ReactNode }) {
  const id = useId()
  const note = useRef<HTMLDivElement>(null)
  const dismiss = useRef(onDismiss)
  // The control that had focus when the note came: Dismiss hands focus back to it.
  const acting = useRef<HTMLElement | null>(null)
  useEffect(() => {
    dismiss.current = onDismiss
  }, [onDismiss])

  useEffect(() => {
    window.dispatchEvent(new CustomEvent(shown, { detail: id }))
    const onShown = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) dismiss.current()
    }
    window.addEventListener(shown, onShown)
    // Room at the foot of the page, so even its last row can scroll clear of the note; then lift the focused control.
    document.body.classList.add('has-action-alert')
    // Tabbing on down the page while the note is up: the browser keeps each newly focused control clear of it.
    const root = document.documentElement
    const padding = root.style.scrollPaddingBottom
    root.style.scrollPaddingBottom = `${(note.current?.getBoundingClientRect().height ?? 72) + 24}px`
    // How far the focused control reaches down behind the note (with a little air), if at all.
    const behind = () => {
      const box = note.current?.getBoundingClientRect()
      return acting.current && box ? acting.current.getBoundingClientRect().bottom - (box.top - 16) : 0
    }
    let frame = requestAnimationFrame(() => {
      const focused = document.activeElement
      acting.current = focused instanceof HTMLElement && focused !== document.body ? focused : null
      if (behind() <= 0) return
      acting.current?.scrollIntoView?.({ block: 'center' })
      // A frame that scrolls itself may centre the control in the frame but not on the screen: then lift the page.
      frame = requestAnimationFrame(() => {
        const still = behind()
        if (still > 0) window.scrollBy(0, still)
      })
    })
    // Escape dismisses it and leaves focus where it was.
    const onKeyDown = (event: KeyboardEvent) => {
      // A sheet or panel with focus takes its own Escape.
      if (event.key === 'Escape' && !event.defaultPrevented && !document.activeElement?.closest('dialog, [data-side-panel]')) dismiss.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener(shown, onShown)
      document.removeEventListener('keydown', onKeyDown)
      cancelAnimationFrame(frame)
      document.body.classList.remove('has-action-alert')
      root.style.scrollPaddingBottom = padding
    }
  }, [id])

  return (
    <div ref={note} role={role} className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-md items-start gap-2 rounded-md border border-transparent bg-paper p-3 text-s-base shadow-[var(--overlay-shadow)]">
      {icon}
      <p className="min-w-0 flex-1">{children}</p>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => {
          onDismiss()
          if (acting.current?.isConnected) acting.current.focus()
        }}
        className="grid size-8 shrink-0 place-items-center rounded-sm text-muted hover:bg-surface hover:text-ink">
        <X size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  )
}
