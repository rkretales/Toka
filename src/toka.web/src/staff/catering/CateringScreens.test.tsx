import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'
import { pinToday } from '../../test/clock'

const eur = (amount: number) => ({ amount, currency: 'EUR' })
const row = { id: 'e1', reference: 'TC-7KQ2MN', status: 'enquiry', eventDate: '2026-11-20', startTime: '12:00', guests: 20, guestName: 'Hana Ito', quoteTotal: null, paid: eur(0), balanceDueOn: '2026-11-13', balanceOverdue: false }
const detail = {
  ...row,
  address: 'Harbour Hall, Quay 4',
  packageId: 'p1',
  guestEmail: 'hana@example.com',
  guestPhone: '+00 800',
  guestId: 'g1',
  message: 'Team lunch',
  depositPaid: eur(0),
  balancePaid: eur(0),
  refunded: eur(0),
  versions: [] as unknown[],
}
const packages = [{ package: { id: 'p1', name: { en: 'Sushi platters', ja: '' }, description: { en: '', ja: '' }, pricePerGuest: eur(38), minGuests: 10 }, vatCategory: 'food', dishIds: [] }]

/** A list row; today is pinned to Tuesday 3 November 2026 where it matters. */
const event = (id: string, status: string, eventDate: string, more: Record<string, unknown> = {}) => ({ ...row, id, reference: `TC-${id.toUpperCase()}`, guestName: `Client ${id}`, status, eventDate, ...more })

describe('staff catering list', () => {
  const pipeline = [
    event('past', 'completed', '2026-10-01', { paid: eur(900), quoteTotal: eur(900) }),
    event('enq', 'enquiry', '2026-12-01'),
    event('paid', 'balance-paid', '2026-11-06', { quoteTotal: eur(1200), paid: eur(1200) }),
    event('soon', 'quoted', '2026-11-08', { quoteTotal: eur(800) }),
    event('late', 'confirmed', '2026-11-05', { quoteTotal: eur(1500), paid: eur(450), balanceDueOn: '2026-10-29', balanceOverdue: true }),
    event('today', 'confirmed', '2026-11-03', { quoteTotal: eur(600), paid: eur(180), balanceDueOn: '2026-11-03' }),
    event('later', 'confirmed', '2026-11-30', { quoteTotal: eur(2000), paid: eur(600), balanceDueOn: '2026-11-23' }),
    event('off', 'cancelled', '2026-11-20'),
  ]

  const referencesIn = (table: HTMLElement) => within(table).getAllByRole('link').map((link) => link.textContent)

  it('opens on what needs action, soonest first, saying why each one is there', async () => {
    pinToday()
    signInAs('Manager')
    server.use(http.get('/api/staff/catering', () => HttpResponse.json(pipeline)))
    await renderApp('/staff/catering')

    expect(await screen.findByRole('button', { name: /Needs action/ })).toHaveAttribute('aria-pressed', 'true')
    const table = screen.getByRole('table', { name: 'Catering events' })
    expect(referencesIn(table)).toEqual(['TC-TODAY', 'TC-LATE', 'TC-SOON', 'TC-ENQ'])
    expect(within(table).getByRole('row', { name: /TC-TODAY/ })).toHaveTextContent(/Today.*Balance due today/)
    expect(within(table).getByRole('row', { name: /TC-LATE/ })).toHaveTextContent('Thu 5 Nov 2026')
    expect(within(table).getByRole('row', { name: /TC-LATE/ })).toHaveTextContent('Balance overdue since Thu 29 Oct')
    expect(within(table).getByRole('row', { name: /TC-SOON/ })).toHaveTextContent('Quote not accepted yet')
    expect(within(table).getByRole('row', { name: /TC-ENQ/ })).toHaveTextContent('Send a quote')
  })

  it('switches to upcoming and past events', async () => {
    pinToday()
    signInAs('Manager')
    server.use(http.get('/api/staff/catering', () => HttpResponse.json(pipeline)))
    const user = userEvent.setup()
    await renderApp('/staff/catering')

    await user.click(await screen.findByRole('button', { name: /Upcoming/ }))
    expect(screen.getByRole('button', { name: /Upcoming/ })).toHaveAttribute('aria-pressed', 'true')
    expect(referencesIn(screen.getByRole('table', { name: 'Catering events' }))).toEqual(['TC-TODAY', 'TC-LATE', 'TC-PAID', 'TC-SOON', 'TC-LATER', 'TC-ENQ'])

    await user.click(screen.getByRole('button', { name: /^Past/ }))
    expect(referencesIn(screen.getByRole('table', { name: 'Catering events' }))).toEqual(['TC-OFF', 'TC-PAST'])
  })

  it('opens on upcoming events when nothing needs action', async () => {
    pinToday()
    signInAs('Manager')
    server.use(http.get('/api/staff/catering', () => HttpResponse.json([pipeline[0], pipeline[2]])))
    await renderApp('/staff/catering')

    expect(await screen.findByRole('button', { name: /Upcoming/ })).toHaveAttribute('aria-pressed', 'true')
    expect(referencesIn(screen.getByRole('table', { name: 'Catering events' }))).toEqual(['TC-PAID'])
  })
})

describe('staff catering', () => {
  it('lists the pipeline and builds a quote from the requested package', async () => {
    pinToday()
    signInAs('Manager')
    const sent: unknown[] = []
    server.use(
      http.get('/api/staff/catering', () => HttpResponse.json([row])),
      http.get('/api/staff/catering/packages', () => HttpResponse.json(packages)),
      http.get('/api/staff/catering/e1', () => HttpResponse.json(detail)),
      http.post('/api/staff/catering/e1/quotes', async ({ request }) => {
        sent.push(await request.json())
        return HttpResponse.json({ number: 1, total: eur(820) }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/catering')

    const table = await screen.findByRole('table', { name: 'Catering events' })
    await user.click(await within(table).findByRole('link', { name: 'TC-7KQ2MN' }))

    expect(await screen.findByRole('heading', { name: 'TC-7KQ2MN · Hana Ito' })).toBeInTheDocument()
    const builder = screen.getByRole('form', { name: 'New quote version' })
    await within(builder).findByRole('option', { name: /Sushi platters/ })
    expect(within(builder).getByLabelText('Package')).toHaveValue('p1')
    expect(within(builder).getByLabelText('Guests')).toHaveValue(20)
    await user.click(within(builder).getByRole('button', { name: 'Add a line' }))
    // The new line's name is next, so it has focus.
    const line = within(builder).getByRole('group', { name: 'Extra line 1' })
    await vi.waitFor(() => expect(within(line).getByLabelText('Item')).toHaveFocus())
    await user.type(within(line).getByLabelText('Item'), 'Delivery and set-up')
    await user.type(within(line).getByLabelText('Price incl. VAT'), '60')
    await user.selectOptions(within(line).getByLabelText('VAT'), 'delivery-fee')
    // What it comes to before it is sent: 20 × €38 + €60, VAT split from each at 9%.
    expect(within(builder).getByText(/^Total/)).toHaveTextContent('Total €820.00 · of which VAT €67.70')
    await user.click(within(builder).getByRole('button', { name: 'Send quote' }))
    await vi.waitFor(() => expect(within(builder).getByRole('status')).toHaveFocus())

    await vi.waitFor(() =>
      expect(sent).toEqual([
        {
          lines: [
            { packageId: 'p1', quantity: 20 },
            { name: 'Delivery and set-up', quantity: 1, unitGross: 60, vatCategory: 'delivery-fee' },
          ],
          note: '',
        },
      ]),
    )
  })

  it('moves a paid event to delivered', async () => {
    signInAs('Manager')
    const moves: unknown[] = []
    server.use(
      http.get('/api/staff/catering/e1', () => HttpResponse.json({ ...detail, status: moves.length ? 'delivered' : 'balance-paid' })),
      http.post('/api/staff/catering/e1/status', async ({ request }) => {
        moves.push(await request.json())
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/catering/e1')

    await user.click(await screen.findByRole('button', { name: 'Mark delivered' }))

    await vi.waitFor(() => expect(moves).toEqual([{ status: 'delivered' }]))
    expect(screen.queryByRole('form', { name: 'New quote version' })).not.toBeInTheDocument()
    // The new status is where focus lands, not the page behind a button that changed under it.
    await vi.waitFor(() => expect(document.activeElement).toHaveTextContent(/^Delivered ·/))
  })

  it('has no detectable accessibility violations', async () => {
    pinToday()
    signInAs('Manager')
    server.use(http.get('/api/staff/catering', () => HttpResponse.json([row])))
    const { container } = await renderApp('/staff/catering')
    await screen.findByRole('link', { name: 'TC-7KQ2MN' })

    await expectNoAxeViolations(container)
  })
})
