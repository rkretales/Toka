import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * A page that can show a SidePanel beside it. From md up an open panel takes a column of its own
 * and the page narrows beside it, so every column of the table and the next row stay in reach;
 * the table frames scroll sideways when they no longer fit (see `TableFrame`). Below md there is no
 * room for both, and the panel slides over the page instead.
 *
 * The page's own content keeps its place in the tree whether or not the panel is open, so opening
 * one never remounts the table (and the button that opened it can take focus back).
 */
export function SidePanelLayout({ panel, children }: { panel: ReactNode; children: ReactNode }) {
  const open = Boolean(panel)
  return (
    <div
      data-panel={open ? 'open' : 'closed'}
      className={`group/panel ${open ? 'md:grid md:grid-cols-[minmax(0,1fr)_20rem] md:items-start md:gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] 2xl:grid-cols-[minmax(0,1fr)_28rem]' : ''}`}
    >
      <div className="min-w-0">{children}</div>
      {panel}
    </div>
  )
}

/**
 * The editor for one row of a long table (DESIGN.md: a side panel, not a sheet). From md up it is
 * not modal: the table stays usable beside it, and choosing another row swaps what the panel shows.
 * Inside a SidePanelLayout it is a sticky column from md up (narrower on a tablet); below md it slides
 * in over the page, full width, and the page behind is inert until it closes. As a column it is 4rem shorter than the screen, the space the top bar and the
 * page's padding take before the page scrolls, so its foot (a form's sticky Save bar) is in view
 * from the start, not only once the page has scrolled.
 *
 * Opening it moves focus into it; Escape or the close button shuts it and focus returns to the
 * button that opened it. A popover inside (a calendar) handles its own Escape first.
 */
export function SidePanel({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLElement>(null)
  // Read while rendering, before the effect below moves focus: this is the button that opened it.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)

  // Below md it covers the page: it is then a modal dialog, and the page behind is inert while it
  // is open, so Tab and a screen reader stay in the panel rather than reaching controls hidden under
  // it (WCAG 2.4.11). From md up it sits beside the page and the page stays usable. Declared before
  // the focus effect, so on close the page is live again before focus goes back to the opener.
  const covering = useCoversPage()
  useEffect(() => {
    if (!covering || !panel.current) return
    const made: Element[] = []
    for (let node: Element = panel.current; node.parentElement && node !== document.body; node = node.parentElement) {
      for (const sibling of Array.from(node.parentElement.children)) {
        if (sibling === node || sibling.hasAttribute('inert') || sibling instanceof HTMLScriptElement) continue
        sibling.setAttribute('inert', '')
        made.push(sibling)
      }
    }
    return () => made.forEach((element) => element.removeAttribute('inert'))
  }, [covering])

  useEffect(() => {
    // It is already in view (fixed, or sticky beside the page), so focusing it must not scroll the page.
    panel.current?.focus({ preventScroll: true })
    return () => {
      if (opener?.isConnected) opener.focus()
    }
  }, [opener])

  // Escape also closes it when focus has fallen out to the page (a button disabled while saving lets go
  // of focus); a key pressed elsewhere in the page is left to whatever has focus there.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && document.activeElement === document.body) onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    // A section, so it may take either role: a dialog over the page on a phone, a complementary column beside it.
    <section
      ref={panel}
      tabIndex={-1}
      role={covering ? 'dialog' : 'complementary'}
      aria-modal={covering || undefined}
      aria-label={label}
      data-side-panel
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) onClose()
      }}
      className="fixed inset-y-0 right-0 z-30 w-full max-w-md overflow-y-auto border-l border-transparent bg-paper px-4 shadow-[var(--overlay-shadow)] focus:outline-hidden md:sticky md:inset-auto md:top-4 md:z-auto md:max-h-[calc(100dvh-var(--staff-chrome,3rem)-2rem)] md:w-auto md:max-w-none md:border-rule md:shadow-none"
    >
      <div className="sticky top-0 z-10 -mx-4 mb-2 flex justify-end bg-paper px-2 pt-2">
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-8 place-items-center rounded-sm text-muted hover:bg-surface hover:text-ink">
          <X size={18} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      {/* The room at the panel's foot is the content's, not the panel's: padding on the scrolling panel would hold a stuck foot bar above its edge. */}
      <div className="pb-6">{children}</div>
    </section>
  )
}

const coversPage = '(max-width: 47.999rem)'

/** Whether the screen is below md, where a side panel slides over the page instead of beside it. */
function useCoversPage() {
  const [covers, setCovers] = useState(() => window.matchMedia?.(coversPage).matches ?? false)
  useEffect(() => {
    const query = window.matchMedia?.(coversPage)
    if (!query) return
    const update = () => setCovers(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return covers
}

/**
 * A side-panel or sheet form's buttons, stuck to the foot of the panel so Save stays in reach however
 * long the form, and wholly on screen: the panel and the sheet keep no padding of their own at the
 * foot, so the bar sits on the screen's edge.
 */
export function PanelFoot({ children }: { children: ReactNode }) {
  return <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-2 border-t border-rule bg-paper px-4 py-3">{children}</div>
}
