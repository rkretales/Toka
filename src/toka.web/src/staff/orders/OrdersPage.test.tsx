import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { pinToday } from '../../test/clock'
import { signInAs } from '../../test/staffSession'

const eur = (amount: number) => ({ amount, currency: 'EUR' })
const orders = [
  { id: 'o1', reference: 'TO-AAAAAA', status: 'completed', method: 'delivery', slotTime: '18:30', guestName: 'Kai Mori', total: eur(52) },
  { id: 'o2', reference: 'TO-BBBBBB', status: 'rejected', method: 'takeaway', slotTime: '19:00', guestName: 'Ana Costa', total: eur(26) },
  { id: 'o3', reference: 'TO-CCCCCC', status: 'pending-payment', method: 'takeaway', slotTime: '19:15', guestName: 'Ida Berg', total: eur(20) },
]

describe('orders list', () => {
  it("lists a day's orders with their status and what they took", async () => {
    pinToday()
    signInAs('Manager')
    const asked: string[] = []
    server.use(
      http.get('/api/staff/orders', ({ request }) => {
        asked.push(new URL(request.url).searchParams.get('date') ?? '')
        return HttpResponse.json(orders)
      }),
    )
    await renderApp('/staff/orders')

    const table = await screen.findByRole('table', { name: 'Orders' })
    expect(await within(table).findByRole('row', { name: /18:30 TO-AAAAAA Kai Mori Delivery Completed €52.00/ })).toBeInTheDocument()
    expect(within(table).getByRole('row', { name: /TO-BBBBBB .* Rejected, refunded/ })).toBeInTheDocument()
    expect(screen.getByText('1 paid order, €52.00')).toBeInTheDocument() // rejected and unpaid orders take nothing

    const user = userEvent.setup()
    expect(asked[0]).toBe('2026-11-03')
    await user.click(screen.getByLabelText('Date'))
    await user.click(screen.getByRole('button', { name: 'Sunday 1 November 2026' }))
    await vi.waitFor(() => expect(asked.at(-1)).toBe('2026-11-01'))
  })

  it('opens an order to show what it is for, where it goes and who to call', async () => {
    pinToday()
    signInAs('Manager')
    server.use(
      http.get('/api/staff/orders', () => HttpResponse.json(orders)),
      http.get('/api/staff/kitchen/orders', () =>
        HttpResponse.json([
          {
            id: 'o1',
            reference: 'TO-AAAAAA',
            status: 'completed',
            method: 'delivery',
            slotTime: '18:30',
            guestName: 'Kai Mori',
            guestPhone: '+31 6 1234 5678',
            address: 'Keizersgracht 1, 1015 CJ',
            notes: 'Ring twice',
            ageCheck: true,
            lines: [
              { name: 'Bento', quantity: 2 },
              { name: 'Junmai, bottle 720 ml', quantity: 1 },
            ],
          },
        ]),
      ),
    )
    const user = userEvent.setup()
    await renderApp('/staff/orders')

    const table = await screen.findByRole('table', { name: 'Orders' })
    const open = await within(table).findByRole('button', { name: 'TO-AAAAAA' })
    expect(open).toHaveAttribute('aria-expanded', 'false')
    await user.click(open)

    expect(open).toHaveAttribute('aria-expanded', 'true')
    const detail = await screen.findByRole('region', { name: 'Order TO-AAAAAA' })
    expect(await within(detail).findByText('2 × Bento')).toBeInTheDocument()
    expect(within(detail).getByText('1 × Junmai, bottle 720 ml')).toBeInTheDocument()
    expect(detail).toHaveTextContent('Keizersgracht 1, 1015 CJ')
    expect(detail).toHaveTextContent('+31 6 1234 5678')
    expect(detail).toHaveTextContent('Ring twice')
    expect(detail).toHaveTextContent('Check ID: alcohol')

    // An order that was never paid never reached the kitchen, and says so.
    await user.click(within(table).getByRole('button', { name: 'TO-CCCCCC' }))
    expect(await screen.findByRole('region', { name: 'Order TO-CCCCCC' })).toHaveTextContent('Not paid, so it never reached the kitchen.')
  })

  it('has no detectable accessibility violations', async () => {
    signInAs('Manager')
    server.use(http.get('/api/staff/orders', () => HttpResponse.json(orders)))
    const { container } = await renderApp('/staff/orders')
    await screen.findByRole('row', { name: /TO-AAAAAA/ })

    await expectNoAxeViolations(container)
  })
})
