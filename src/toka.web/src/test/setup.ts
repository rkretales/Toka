import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { server } from './server'

// SignalR is a live-update layer over normal fetching; component tests cover the fetched state.
vi.mock('../app/live', () => ({ subscribe: () => () => undefined, subscribeOrder: () => () => undefined }))

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  vi.useRealTimers()
  server.resetHandlers()
  cleanup()
})
afterAll(() => server.close())
