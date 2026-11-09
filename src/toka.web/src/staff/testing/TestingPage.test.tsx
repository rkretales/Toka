import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const scenarios = [
  { group: "Today's service", title: 'Seated: dining room, 2 guests, today 18:00', detail: 'Sofia Rossi', reference: 'TK-TEST03', path: '/booking/test-booking-03' },
  { group: 'Bookings', title: 'Awaiting payment: tatami room, 6 guests, Wed 4 Nov 19:00', detail: 'Yui Suzuki', reference: 'TK-TEST14', path: '/pay/p1' },
  { group: 'Orders', title: 'Placed: delivery at 19:30', detail: 'Kaito Kobayashi', reference: 'TO-TEST01', path: '/order/test-order-01' },
  { group: 'Catering', title: 'Enquiry: 24 guests on Thu 19 Nov', detail: 'Willow Street School events team', reference: 'TC-TEST01', path: '/staff/catering/e1' },
]

function withScenarios() {
  signInAs('Manager')
  server.use(http.get('/api/restaurant', () => HttpResponse.json({ name: 'Tōka', currency: 'EUR', timeZone: 'Europe/Amsterdam', demo: true, scenarios: true })))
}

describe('testing guide', () => {
  it('lists the test data by group with guest links, and resets it after a confirmation', async () => {
    withScenarios()
    let resets = 0
    server.use(
      http.get('/api/staff/demo/scenarios', () => HttpResponse.json(scenarios)),
      http.post('/api/staff/demo/scenarios/reset', () => {
        resets++
        return HttpResponse.json(scenarios)
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/testing')

    expect(await screen.findByRole('link', { name: 'Testing' })).toBeInTheDocument()
    const orders = await screen.findByRole('table', { name: 'Orders' })
    expect(within(orders).getByRole('link', { name: /Open as guest for TO-TEST01/ })).toHaveAttribute('href', '/order/test-order-01')
    expect(within(screen.getByRole('table', { name: 'Bookings' })).getByRole('link', { name: /Pay as guest/ })).toHaveAttribute('target', '_blank')
    expect(within(screen.getByRole('table', { name: 'Catering' })).getByRole('link', { name: 'Open in staff app' })).toHaveAttribute('href', '/staff/catering/e1')

    await user.click(screen.getByRole('button', { name: 'Reset test data…' }))
    expect(resets).toBe(0)
    await user.click(screen.getByRole('button', { name: 'Reset test data' }))
    await vi.waitFor(() => expect(resets).toBe(1))
    expect(await screen.findByRole('status')).toHaveTextContent('Test data reset.')
  })

  it('is not in the navigation without test data', async () => {
    signInAs('Manager')
    await renderApp('/staff')

    await screen.findByRole('link', { name: 'Floor' })
    expect(screen.queryByRole('link', { name: 'Testing' })).not.toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    withScenarios()
    server.use(http.get('/api/staff/demo/scenarios', () => HttpResponse.json(scenarios)))
    const { container } = await renderApp('/staff/testing')
    await screen.findByRole('table', { name: 'Orders' })

    await expectNoAxeViolations(container)
  })
})
