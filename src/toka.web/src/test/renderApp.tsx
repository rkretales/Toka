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
  await screen.findByRole('main')
  return { ...view, router }
}
