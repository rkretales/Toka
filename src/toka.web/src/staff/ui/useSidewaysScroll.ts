import { useCallback, useEffect, useRef, useState } from 'react'

/** Whether a sideways-scrolling frame is wider inside than out, whether it has been scrolled from its left edge, and whether more of it lies to the right. */
export function useSidewaysScroll() {
  const frame = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState({ overflows: false, scrolled: false, more: false })
  const measure = useCallback(() => {
    const element = frame.current
    if (!element) return
    const overflows = element.scrollWidth > element.clientWidth + 1
    const scrolled = overflows && element.scrollLeft > 0
    const more = overflows && element.scrollLeft + element.clientWidth < element.scrollWidth - 1
    setScroll((now) => (now.overflows === overflows && now.scrolled === scrolled && now.more === more ? now : { overflows, scrolled, more }))
  }, [])
  useEffect(() => {
    measure()
    if (typeof ResizeObserver === 'undefined' || !frame.current) return
    const observer = new ResizeObserver(measure)
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [measure])
  return { frame, scroll, measure }
}
