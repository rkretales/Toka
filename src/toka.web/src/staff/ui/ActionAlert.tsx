import { CircleAlert, X } from 'lucide-react'
import { staffProblem } from './problems'

/**
 * Says that a one-tap action on a list (Arrived, Start, Mark contacted) did not go through, where the
 * user is: pinned to the bottom of the screen rather than at the top of a page they have scrolled
 * down. It names the thing acted on, uses the app's own words, and leaves focus on the action so it
 * can be tried again; it is announced, and it stays until dismissed or the next action.
 */
export function ActionAlert({ error, subject, onDismiss }: { error: unknown; subject: string; onDismiss: () => void }) {
  if (!error) return null
  return (
    <div role="alert" className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-md items-start gap-2 rounded-md bg-paper p-3 text-s-base shadow-[var(--overlay-shadow)]">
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
