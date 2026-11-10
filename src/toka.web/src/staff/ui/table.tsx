import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { useSidewaysScroll } from './useSidewaysScroll'

/**
 * A staff table's frame (DESIGN.md: text left, numbers right, tabular numerals, sticky headers).
 *
 * From xl up the page scrolls and the header row sticks to the top of the window. Below xl a wide
 * table would push the whole page sideways, so the frame scrolls itself instead, both ways and at
 * most 80% of the screen tall: the header still sticks (inside the frame), and `firstCell` keeps
 * the first column in view while the others slide under it. Beside an open side panel (see
 * `SidePanelLayout`) the table is narrower than it would be on its own, so it scrolls the same way
 * at any width.
 */
export function TableFrame({
  children,
  edgeFade = true,
}: {
  children: ReactNode
  /** Off when the table holds its actions column at the edge (`lastCell`): a line beneath says it scrolls instead. */
  edgeFade?: boolean
}) {
  const { frame, scroll, measure } = useSidewaysScroll()
  return (
    <div className="relative">
      {/* relative: screen-reader-only text in the cells is placed against this frame, not the page. */}
      {/* data-table-frame: inside, each cell draws its own row rule (see index.css), so a held cell keeps its rule as it moves. */}
      <div ref={frame} onScroll={measure} data-table-frame data-overflows={scroll.overflows} data-scrolled={scroll.scrolled} className="group/frame relative max-xl:max-h-[80dvh] max-xl:overflow-auto group-data-[panel=open]/panel:max-h-[80dvh] group-data-[panel=open]/panel:overflow-auto">
        {children}
      </div>
      {/* While more of the table lies to the right, its edge fades: the cue that it scrolls. */}
      {edgeFade && scroll.more && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-paper to-transparent" />}
      {/* A line beneath says more columns lie to the right, as the floor plan does (and, with the actions held at the edge, there is no edge to fade). */}
      {scroll.overflows && (
        <p aria-hidden="true" className={`mt-1 flex items-center gap-1 text-s-xs text-muted ${scroll.more ? '' : 'invisible'}`}>
          Scroll sideways for more columns
          <ArrowRight size={14} strokeWidth={1.5} />
        </p>
      )}
    </div>
  )
}

/**
 * A column header: the small-label style, stuck to the top. Its rule is an inset shadow because a
 * collapsed table border stays behind when a sticky cell moves.
 */
export const headCell = 'sticky top-0 z-10 bg-paper px-3 py-2 align-bottom text-s-xs font-medium text-muted shadow-[inset_0_-1px_0_var(--rule)]'

/** A body cell: at least 12px either side, so neighbouring figures never run together. */
export const cell = 'px-3 py-1.5'

/** Figures: right-aligned and never broken across lines (the table carries `tabular`). */
export const figure = 'text-right whitespace-nowrap'

/**
 * The first cell of a row (or the header), held in place when the frame scrolls sideways: below
 * xl, or beside an open side panel. It takes the row's background, so rows set one (bg-paper
 * unless highlighted).
 */
// Its row rule is its own (TableFrame lays its table out with separate cell borders), so it moves with
// it. Once the table has scrolled from its left edge, figures passing under it fade out beside it in
// the row's own background rather than show cut in half ("5.00" for "€95.00"), as at the held actions.
export const firstCell =
  'max-xl:sticky max-xl:left-0 max-xl:z-[1] max-xl:bg-inherit group-data-[panel=open]/panel:sticky group-data-[panel=open]/panel:left-0 group-data-[panel=open]/panel:z-[1] group-data-[panel=open]/panel:bg-inherit ' +
  'group-data-[scrolled=true]/frame:after:pointer-events-none group-data-[scrolled=true]/frame:after:absolute group-data-[scrolled=true]/frame:after:top-0 group-data-[scrolled=true]/frame:after:bottom-px group-data-[scrolled=true]/frame:after:left-full group-data-[scrolled=true]/frame:after:w-8 group-data-[scrolled=true]/frame:after:bg-inherit group-data-[scrolled=true]/frame:after:[mask-image:linear-gradient(to_right,black_50%,transparent)]'
/**
 * The actions cell of a row (or the header), held at the right edge when the frame scrolls
 * sideways: a row's action never needs a scroll. While the table does scroll, figures passing under
 * it are covered for its first 16px and fade out beyond, in the row's own background (a highlighted
 * row too), rather than show a stray sliver (a lone "€"); when everything fits, nothing fades.
 */
// Written out in full: Tailwind finds class names by reading the source.
const heldFade =
  'group-data-[overflows=true]/frame:before:pointer-events-none group-data-[overflows=true]/frame:before:absolute group-data-[overflows=true]/frame:before:top-0 group-data-[overflows=true]/frame:before:bottom-px group-data-[overflows=true]/frame:before:right-full group-data-[overflows=true]/frame:before:w-8 group-data-[overflows=true]/frame:before:bg-inherit group-data-[overflows=true]/frame:before:[mask-image:linear-gradient(to_left,black_50%,transparent)]'
export const lastCell =
  'max-xl:sticky max-xl:right-0 max-xl:z-[1] max-xl:bg-inherit group-data-[panel=open]/panel:sticky group-data-[panel=open]/panel:right-0 group-data-[panel=open]/panel:z-[1] group-data-[panel=open]/panel:bg-inherit ' +
  heldFade
export const lastHeadCell = `max-xl:right-0 max-xl:z-20 group-data-[panel=open]/panel:right-0 group-data-[panel=open]/panel:z-20 ${heldFade}`
export const firstHeadCell = 'max-xl:left-0 max-xl:z-20 group-data-[panel=open]/panel:left-0 group-data-[panel=open]/panel:z-20'
