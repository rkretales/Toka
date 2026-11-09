import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * A sheet at the right edge of the screen for editing one row of a long table, so the table keeps
 * its full width while nothing is being edited (full width on a phone). It is not modal: the table
 * stays usable beside it, and choosing another row swaps what the sheet shows.
 *
 * Opening it moves focus into it; Escape or the close button shuts it and focus returns to the
 * button that opened it. A popover inside (a calendar) handles its own Escape first.
 */
export function SidePanel({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null)
  // Read while rendering, before the effect below moves focus: this is the button that opened it.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)

  useEffect(() => {
    panel.current?.focus()
    return () => {
      if (opener?.isConnected) opener.focus()
    }
  }, [opener])

  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label={label}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) onClose()
      }}
      className="fixed inset-y-0 right-0 z-30 w-full max-w-md overflow-y-auto bg-paper px-4 pb-6 shadow-[var(--overlay-shadow)] outline-none"
    >
      <div className="sticky top-0 z-10 -mx-4 mb-2 flex justify-end bg-paper px-2 pt-2">
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-8 place-items-center rounded-sm text-muted hover:bg-surface hover:text-ink">
          <X size={18} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      {children}
    </aside>
  )
}
