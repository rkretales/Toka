import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

/** API mock at the network seam. Tests add handlers with server.use(...); these are always there. */
export const server = setupServer(
  // Pages that name a package (the quote, the catering form) look the packages up; a test that cares adds its own.
  http.get('/api/catering/packages', () => HttpResponse.json([])),
  http.get('/api/restaurant', () => HttpResponse.json({ name: 'Tōka', currency: 'EUR', timeZone: 'Europe/Amsterdam', demo: true })),
  // From Tuesday 3 November 2026, sixty days ahead, closed on Mondays.
  http.get('/api/availability/days', () => HttpResponse.json(openDays('2026-11-03', 60, (date) => new Date(`${date}T00:00:00Z`).getUTCDay() !== 1))),
)

export function openDays(from: string, length: number, isOpen: (date: string) => boolean) {
  const dates = Array.from({ length: length + 1 }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10))
  return { from, to: dates[length], open: dates.filter(isOpen) }
}
