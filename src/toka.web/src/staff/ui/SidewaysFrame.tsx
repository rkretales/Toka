import type { ReactNode } from 'react'
import { useSidewaysScroll } from './useSidewaysScroll'

/** A row that scrolls sideways when it does not fit (the kitchen's stages), with its right edge fading while more lies there. */
export function SidewaysFrame({ className, children }: { className: string; children: ReactNode }) {
  const { frame, scroll, measure } = useSidewaysScroll()
  return (
    <div className="relative">
      <div ref={frame} onScroll={measure} className={`relative overflow-x-auto ${className}`}>
        {children}
      </div>
      {scroll.more && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-paper to-transparent" />}
    </div>
  )
}
