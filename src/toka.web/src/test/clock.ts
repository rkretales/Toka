import { vi } from 'vitest'

/**
 * Pins today to Tuesday 3 November 2026 for a test that opens a calendar, so the month it opens
 * on does not depend on the day the suite runs. Only Date is faked; timers stay real.
 */
export function pinToday() {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-03T09:00:00Z') })
}
