import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, vi } from 'vitest'
import { server } from './server'

// SignalR is a live-update layer over normal fetching; component tests cover the fetched state.
vi.mock('../app/live', () => ({
  subscribe: () => () => undefined,
  subscribeOrder: () => () => undefined,
  watchConnection: (_path: string, onChange: (status: string) => void) => {
    onChange('live')
    return () => undefined
  },
}))

// jsdom has no modal dialogs. Browsers open with showModal() and, on close(), fire 'close' a task
// later; tests get the same, so a sheet that reacts to its close event is tested as it runs.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return
    this.removeAttribute('open')
    setTimeout(() => this.dispatchEvent(new Event('close')))
  }
}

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
