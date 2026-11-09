import { createMemoryHistory } from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { App } from '../app/App'
import { createAppRouter } from '../app/router'
import { createQueryClient } from '../app/queryClient'

/** Renders the whole app at a URL, the way a visitor would land on it. */
export async function renderApp(path: string) {
  const queryClient = createQueryClient()
  const router = createAppRouter({ queryClient, history: createMemoryHistory({ initialEntries: [path] }) })
  const view = render(<App router={router} queryClient={queryClient} />)
  // Generous: under a full parallel run the first render of a lazy route can take a few seconds.
  await screen.findByRole('main', {}, { timeout: 5000 })
  return { ...view, router }
}
