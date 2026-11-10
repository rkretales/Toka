import type { ReactNode } from 'react'
import { useSidewaysScroll } from './useSidewaysScroll'

/** A row that scrolls sideways when it does not fit (the kitchen's stages), with its right edge fading while more lies there. */
export function SidewaysFrame({ className, children }: { className: string; children: ReactNode }) {
  const { frame, scroll, measure } = useSidewaysScroll()
  return (
    <div className="relative">
      {/* A control tabbed to scrolls wholly into view, clear of the fade (the browser only scrolls one that is wholly outside). */}
      <div
        ref={frame}
        onScroll={measure}
        onFocus={(event) => event.target instanceof HTMLElement && event.target !== event.currentTarget && event.target.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })}
        className={`relative scroll-px-10 overflow-x-auto ${className}`}
      >
        {children}
      </div>
      {scroll.more && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-paper to-transparent" />}
    </div>
  )
}
