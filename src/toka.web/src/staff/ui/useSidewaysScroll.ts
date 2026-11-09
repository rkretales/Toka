import { useCallback, useEffect, useRef, useState } from 'react'

/** Whether a sideways-scrolling frame is wider inside than out, and whether more of it lies to the right. */
export function useSidewaysScroll() {
  const frame = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState({ overflows: false, more: false })
  const measure = useCallback(() => {
    const element = frame.current
    if (!element) return
    const overflows = element.scrollWidth > element.clientWidth + 1
    const more = overflows && element.scrollLeft + element.clientWidth < element.scrollWidth - 1
    setScroll((now) => (now.overflows === overflows && now.more === more ? now : { overflows, more }))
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
