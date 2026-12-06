import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

/**
 * A panel that slides over the right of the screen for a task that interrupts the list, such as
 * taking a phone booking at the host stand. A native modal dialog: focus moves in to its heading
 * (the content's first h2) and is kept there, Escape closes it, and focus returns to the button
 * that opened it. Its content mounts
 * only while it is open, so each opening starts fresh. Like every overlay it is lifted by one soft
 * shadow and has no border (DESIGN.md, Elevation).
 */
export function Sheet({ label, open, onClose, onClosed, children }: { label: string; open: boolean; onClose: () => void; /** After it has closed and the browser has put focus back: the place to move focus on from. */ onClosed?: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  // A close the page asks for (another sheet opening) must not report back as the user closing it,
  // or the page would close the sheet that is opening in its place.
  const closingForPage = useRef(false)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) {
      if (typeof element.showModal === 'function') element.showModal()
      else element.setAttribute('open', '')
      // The dialog puts focus on Close; the heading says what opened instead, and Tab goes on into the form.
      const heading = element.querySelector<HTMLElement>('h2')
      if (heading) {
        heading.tabIndex = -1
        heading.focus()
      }
    } else if (!open && element.open) {
      closingForPage.current = true
      if (typeof element.close === 'function') element.close()
      else element.removeAttribute('open')
    }
  }, [open])

  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onClose={() => {
        if (closingForPage.current) closingForPage.current = false
        else onClose()
        onClosed?.()
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-md overflow-y-auto border-0 border-l border-transparent bg-paper p-0 text-ink shadow-[var(--overlay-shadow)] backdrop:bg-scrim"
    >
      <div className="sticky top-0 z-10 flex justify-end bg-paper px-2 pt-2">
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-9 place-items-center rounded-sm hover:bg-surface">
          <X size={18} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      <div className="px-4 pb-6">{open && children}</div>
    </dialog>
  )
}
