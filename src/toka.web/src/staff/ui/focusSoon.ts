/**
 * Moves focus to an element once it has been drawn, and brings its whole group into view (a
 * question with its buttons), so the choice it asks for is on screen, not just its first line.
 */
export function focusSoon(id: string) {
  requestAnimationFrame(() => {
    const target = document.getElementById(id)
    target?.focus({ preventScroll: true })
    ;(target?.closest<HTMLElement>('[role="group"]') ?? target)?.scrollIntoView?.({ block: 'nearest' })
  })
}
