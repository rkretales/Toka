import { useRouterState } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'

/**
 * After an in-app move to another page, focus goes to that page's heading, as a full page load would
 * start a screen reader at the top: otherwise focus stays on a link or button that is gone, which
 * leaves it on the page behind. The first page of a visit is left alone, and a page that has already
 * put focus somewhere of its own (a booked page on its heading) keeps it. A page still loading its
 * data has no heading yet, so the heading is awaited (for a few seconds) rather than given up on.
 *
 * It waits for the move to resolve: the router changes the address first and keeps the old page on
 * screen while the new one loads, and that page's heading must not be the one focused.
 */
export function useFocusOnNavigate(pathname: string, scope: string) {
  const resolved = useRouterState({ select: (state) => state.resolvedLocation?.pathname })
  const first = useRef(true)
  useEffect(() => {
    if (resolved !== pathname) return
    if (first.current) {
      first.current = false
      return
    }
    // The control that moved here (a rail link), or the body once that control has gone.
    const from = document.activeElement
    let observer: MutationObserver | undefined
    let timer = 0
    const attempt = () => {
      const main = document.querySelector<HTMLElement>(scope)
      const active = document.activeElement
      // The user, or the page itself, has put focus somewhere since: leave it there.
      if (active && active !== document.body && active !== from && active !== main) return true
      const heading = main?.querySelector<HTMLElement>('h1')
      if (!heading) return false
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1')
      heading.focus({ preventScroll: true })
      return true
    }
    const frame = requestAnimationFrame(() => {
      if (attempt()) return
      observer = new MutationObserver(() => {
        if (attempt()) observer?.disconnect()
      })
      observer.observe(document.body, { childList: true, subtree: true })
      timer = window.setTimeout(() => observer?.disconnect(), 8000)
    })
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      window.clearTimeout(timer)
    }
  }, [pathname, resolved, scope])
}
