import { useEffect } from 'react'

/** Names the browser tab after the page, so each page is told apart in tabs, history and screen readers (WCAG 2.4.2). */
export function useDocumentTitle(title: string | null) {
  useEffect(() => {
    // null leaves the title to the page inside, as a frame does when it does not know the page.
    if (title !== null) document.title = title
  }, [title])
}
