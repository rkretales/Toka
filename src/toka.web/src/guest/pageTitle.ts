import { createContext, useContext, useEffect } from 'react'

/** Set by the guest frame: a page that knows better than its address what it is calls it with its own title. */
export const PageTitleContext = createContext<(title: string | null) => void>(() => {})

/** Names the tab from inside a guest page, over the frame's name for the address, until the page goes. */
export function usePageTitle(title: string) {
  const setTitle = useContext(PageTitleContext)
  useEffect(() => {
    setTitle(title)
    return () => setTitle(null)
  }, [setTitle, title])
}
