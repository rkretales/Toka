import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

/** API mock at the network seam. Tests add handlers with server.use(...); these are always there. */
export const server = setupServer(
  http.get('/api/restaurant', () => HttpResponse.json({ name: 'Tōka', currency: 'EUR', timeZone: 'Europe/Amsterdam', demo: true })),
)
