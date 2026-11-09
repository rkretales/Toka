import { useEffect, useRef } from 'react'

/**
 * After an in-app move to another page, focus goes to that page's heading, as a full page load would
 * start a screen reader at the top: otherwise focus stays on a link or button that is gone, which
 * leaves it on the page behind. The first page of a visit is left alone, and a page that has already
 * put focus somewhere of its own (a booked page on its heading) keeps it.
 */
export function useFocusOnNavigate(pathname: string, scope: string) {
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    let tries = 0
    let timer = 0
    const attempt = () => {
      const main = document.querySelector<HTMLElement>(scope)
      if (main?.contains(document.activeElement) && document.activeElement !== main) return
      const heading = main?.querySelector<HTMLElement>('h1')
      if (heading) {
        if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1')
        heading.focus({ preventScroll: true })
        return
      }
      // A page still loading its data has no heading yet: try again shortly, for up to a second.
      if (tries++ < 20) timer = window.setTimeout(attempt, 50)
    }
    const frame = requestAnimationFrame(attempt)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [pathname, scope])
}
