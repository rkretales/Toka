import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { server } from './server'

// SignalR is a live-update layer over normal fetching; component tests cover the fetched state.
vi.mock('../app/live', () => ({ subscribe: () => () => undefined, subscribeOrder: () => () => undefined }))

// A full parallel run slows the first render of lazy routes; findBy waits up to 3s rather than 1s.
configure({ asyncUtilTimeout: 3000 })

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  vi.useRealTimers()
  server.resetHandlers()
  cleanup()
  // A basket, a theme or a just-booked mark left by one test must not leak into the next.
  localStorage.clear()
  sessionStorage.clear()
})
afterAll(() => server.close())
