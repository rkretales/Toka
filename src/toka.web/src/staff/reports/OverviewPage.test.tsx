import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const day = (date: string, dineIn: number, delivery = 0) => ({ date, dineIn, delivery, takeaway: 0, catering: 0 })
const figures = (netRevenue: number, covers: number, overrides: Record<string, unknown> = {}) => ({
  from: '2026-10-07',
  to: '2026-11-03',
  netRevenue,
  byChannel: { dineIn: netRevenue - 400, delivery: 300, takeaway: 100, catering: 0 },
  byDay: [day('2026-11-02', 0), day('2026-11-03', 1200, 300)],
  byService: [
    { service: 'Dinner', net: 900 },
    { service: 'Lunch', net: 300 },
  ],
  covers,
  spendPerCover: 105.51,
  averageOrderValue: 35.78,
  foodCostPercent: 29,
  noShowRate: 2.5,
  repeatGuestRate: 31.4,
  topByQuantity: [{ itemId: 'k', name: 'Kaiseki, seasonal', quantity: 120, net: 15963.3 }],
  topByRevenue: [{ itemId: 'k', name: 'Kaiseki, seasonal', quantity: 120, net: 15963.3 }],
  busiestHours: [{ weekday: 'saturday', hour: 19, covers: 64, orders: 12 }],
  pipeline: [{ status: 'confirmed', events: 3, value: 4200 }],
  quoteConversionRate: 62.5,
  ...overrides,
})

describe('overview dashboard', () => {
  it('shows the period figures against the previous period, and a table for every chart', async () => {
    signInAs('Manager')
    const asked: string[] = []
    server.use(
      http.get('/api/staff/reports/overview', ({ request }) => {
        asked.push(new URL(request.url).search)
        return HttpResponse.json({ currency: 'EUR', current: figures(48000, 455), previous: figures(40000, 410, { from: '2026-09-09', to: '2026-10-06' }) })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/reports')

    const revenue = await screen.findByRole('group', { name: 'Net revenue' })
    expect(revenue).toHaveTextContent('€48,000.00')
    expect(revenue).toHaveTextContent('Better: up 20.0% on the previous 28 days')
    expect(screen.getByRole('group', { name: 'Covers' })).toHaveTextContent('455')
    expect(screen.getByRole('img', { name: /Net revenue by day and channel/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show revenue as a table' }))
    const table = screen.getByRole('table', { name: 'Net revenue by day and channel' })
    expect(within(table).getByRole('row', { name: /3 Nov €1,200.00 €300.00/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Last 7 days' }))
    await vi.waitFor(() => expect(asked.at(-1)).toMatch(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/))
    expect(screen.getByRole('table', { name: 'Top dishes by quantity' })).toHaveTextContent('Kaiseki, seasonal')
  })

  it('says in words whether each change is better or worse, since a rise is good for some figures and bad for others', async () => {
    signInAs('Manager')
    server.use(
      http.get('/api/staff/reports/overview', () =>
        HttpResponse.json({
          currency: 'EUR',
          current: figures(48000, 400, { noShowRate: 4.3, foodCostPercent: 29, repeatGuestRate: 31.4 }),
          previous: figures(40000, 410, { noShowRate: 3, foodCostPercent: 31, repeatGuestRate: 31.4 }),
        }),
      ),
    )
    await renderApp('/staff/reports')

    expect(await screen.findByRole('group', { name: 'No-show rate' })).toHaveTextContent('Worse: up 1.3 points on the previous 28 days')
    expect(screen.getByRole('group', { name: 'Food cost' })).toHaveTextContent('Better: down 2.0 points on the previous 28 days')
    expect(screen.getByRole('group', { name: 'Covers' })).toHaveTextContent('Worse: down 2.4% on the previous 28 days')
    expect(screen.getByRole('group', { name: 'Repeat guests' })).toHaveTextContent('Same as the previous 28 days')
  })

  it('labels the revenue axis in whole amounts and the days by week', async () => {
    signInAs('Manager')
    const month = Array.from({ length: 28 }, (_, i) => day(new Date(Date.UTC(2026, 9, 7 + i)).toISOString().slice(0, 10), i === 27 ? 15000 : 4000))
    server.use(http.get('/api/staff/reports/overview', () => HttpResponse.json({ currency: 'EUR', current: figures(48000, 455, { byDay: month }), previous: figures(40000, 410) })))
    await renderApp('/staff/reports')

    const chart = (await screen.findByRole('img', { name: /Net revenue by day and channel/ })).closest('figure')!
    for (const label of ['€5k', '€10k', '€15k']) expect(within(chart).getByText(label)).toBeInTheDocument()
    for (const monday of ['12 Oct', '19 Oct', '26 Oct', '2 Nov']) expect(within(chart).getByText(monday)).toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    signInAs('Manager')
    server.use(http.get('/api/staff/reports/overview', () => HttpResponse.json({ currency: 'EUR', current: figures(48000, 455), previous: figures(40000, 410) })))
    const { container } = await renderApp('/staff/reports')
    await screen.findByRole('group', { name: 'Net revenue' })

    await expectNoAxeViolations(container)
  })
})
