import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const eur = (amount: number) => ({ amount, currency: 'EUR' })

function booking(id: string, name: string, status: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    reference: `TK-${id.toUpperCase()}`,
    area: 'dining-room',
    localTime: '19:00',
    localEndTime: '21:30',
    partySize: 2,
    guestName: name,
    status,
    tables: ['T1'],
    allergies: [],
    dietaryNotes: '',
    occasion: '',
    seatingPreference: '',
    notes: '',
    depositPaid: null,
    depositSettled: true,
    isWalkIn: false,
    ...overrides,
  }
}

const resources = [
  { id: 'r1', code: 'T1', area: 'dining-room', seats: 2, x: 6, y: 6, width: 8, height: 8 },
  { id: 'r5', code: 'T5', area: 'dining-room', seats: 4, x: 24, y: 6, width: 12, height: 8 },
]

const publicMenu = {
  sections: [{ id: 's1', name: { en: 'Sashimi', ja: '' }, kind: 'food', dishes: [{ id: 'd1', name: { en: 'Sea bream', ja: '' }, description: { en: '', ja: '' }, grossPrice: eur(24), allergens: [], soldOut: false }] }],
  setMenus: [],
}

describe('floor', () => {
  let statusPosts: { id: string; body: unknown }[]
  let billPost: unknown
  let day: ReturnType<typeof booking>[]

  beforeEach(() => {
    signInAs('Host')
    statusPosts = []
    billPost = undefined
    day = [
      booking('a1', 'Mika Tanaka', 'confirmed', { allergies: ['sesame'], tables: ['T5'], partySize: 4, occasion: 'Birthday' }),
      booking('b2', 'Jan de Vries', 'seated'),
    ]
    server.use(
      http.get('/api/staff/floor', () => HttpResponse.json({ date: '2026-11-10', bookings: day, resources })),
      http.get('/api/staff/waitlist', () =>
        HttpResponse.json([{ id: 'w1', date: '2026-11-10', name: 'Ren Ito', email: 'ren@example.com', phone: '', service: 'Dinner', area: 'counter', partySize: 2, status: 'waiting', canSeatNow: true }]),
      ),
      http.post('/api/staff/bookings/:id/status', async ({ params, request }) => {
        statusPosts.push({ id: params.id as string, body: await request.json() })
        return new HttpResponse(null, { status: 204 })
      }),
      http.get('/api/menu', () => HttpResponse.json(publicMenu)),
      http.post('/api/staff/bookings/b2/bill', async ({ request }) => {
        billPost = await request.json()
        return HttpResponse.json(
          { id: 'bill1', bookingId: 'b2', closedAt: '2026-11-10T20:00:00Z', covers: 2, paymentMethod: 'card', lines: [], vat: [], net: eur(44.04), gross: eur(48) },
          { status: 201 },
        )
      }),
    )
  })

  it('lists the day with tables, allergies in words, and the next step for each party', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/floor?date=2026-11-10')

    const list = await screen.findByRole('table', { name: 'Bookings' })
    const tanaka = within(list).getByRole('row', { name: /Mika Tanaka/ })
    expect(tanaka).toHaveTextContent('T5')
    expect(within(tanaka).getByText('Allergy: sesame')).toBeInTheDocument()
    expect(within(tanaka).getByText('Confirmed')).toBeInTheDocument()

    await user.click(within(tanaka).getByRole('button', { name: 'Arrived: Mika Tanaka' }))
    expect(statusPosts).toEqual([{ id: 'a1', body: { status: 'arrived' } }])
  })

  it('shows the floor plan with what is on each table', async () => {
    await renderApp('/staff/floor?date=2026-11-10')

    const plan = await screen.findByRole('img', { name: /floor plan/i })
    expect(within(plan).getByText('T1')).toBeInTheDocument()
    // A booked table shows when its party is due.
    expect(within(plan).getByText('19:00')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Tables' })).toHaveTextContent('T1: seated, Jan de Vries (2)')
    const legend = screen.getByRole('list', { name: 'Key' })
    expect(within(legend).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Seated', 'Arrived', 'Booked next', 'Late', 'Free'])
  })

  it('lists tables in number order, T2 before T10, then the tatami rooms', async () => {
    server.use(
      http.get('/api/staff/floor', () =>
        HttpResponse.json({
          date: '2026-11-10',
          bookings: [],
          resources: [
            { id: 'r10', code: 'T10', area: 'dining-room', seats: 4, x: 40, y: 6, width: 8, height: 8 },
            { id: 'r2', code: 'T2', area: 'dining-room', seats: 2, x: 6, y: 20, width: 8, height: 8 },
            { id: 'r1', code: 'T1', area: 'dining-room', seats: 2, x: 6, y: 6, width: 8, height: 8 },
            { id: 'r9', code: 'Ume', area: 'tatami-room', seats: 8, x: 60, y: 6, width: 20, height: 20 },
          ],
        }),
      ),
    )
    await renderApp('/staff/floor?date=2026-11-10')

    const tables = await screen.findByRole('list', { name: 'Tables' })
    expect(within(tables).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['T1: free', 'T2: free', 'T10: free', 'Ume: free'])
  })

  it('tells an arrived party apart from a seated one', async () => {
    day = [booking('a1', 'Mika Tanaka', 'arrived', { tables: ['T5'] }), booking('b2', 'Jan de Vries', 'seated')]
    await renderApp('/staff/floor?date=2026-11-10')

    const plan = await screen.findByRole('img', { name: /floor plan/i })
    expect(within(plan).getByText('arrived')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Tables' })).toHaveTextContent('T5: arrived, Mika Tanaka (2)')
  })

  it('says where the host is looking when a row action does not go through, naming the party', async () => {
    server.use(http.post('/api/staff/bookings/:id/status', () => new HttpResponse(null, { status: 503 })))
    const user = userEvent.setup()
    await renderApp('/staff/floor?date=2026-11-10')

    const list = await screen.findByRole('table', { name: 'Bookings' })
    const tanaka = within(list).getByRole('row', { name: /Mika Tanaka/ })
    await user.click(within(tanaka).getByRole('button', { name: 'Arrived: Mika Tanaka' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Arrived for Mika Tanaka: That did not go through. Try again in a moment.')
    expect(within(tanaka).getByRole('button', { name: 'Arrived: Mika Tanaka' })).toHaveFocus()
  })

  it('ranks the next step for a party above the other choices', async () => {
    await renderApp('/staff/floor?date=2026-11-10')

    const list = await screen.findByRole('table', { name: 'Bookings' })
    const tanaka = within(list).getByRole('row', { name: /Mika Tanaka/ })
    expect(within(tanaka).getByRole('button', { name: 'Arrived: Mika Tanaka' })).toHaveAttribute('data-rank', 'primary')
    expect(within(tanaka).getByRole('button', { name: 'Seated: Mika Tanaka' })).toHaveAttribute('data-rank', 'secondary')
    expect(within(tanaka).getByRole('button', { name: 'No-show: Mika Tanaka' })).toHaveAttribute('data-rank', 'secondary')
    const seated = within(list).getByRole('row', { name: /Jan de Vries/ })
    expect(within(seated).getByRole('button', { name: 'Close bill: Jan de Vries' })).toHaveAttribute('data-rank', 'primary')
  })

  it('closes a seated party bill from the menu', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/floor?date=2026-11-10')

    await user.click(await screen.findByRole('button', { name: 'Close bill: Jan de Vries' }))
    const form = await screen.findByRole('form', { name: 'Bill: Jan de Vries' })
    await user.click(await within(form).findByRole('button', { name: 'Add Sea bream' }))
    await user.click(within(form).getByRole('button', { name: 'Add Sea bream' }))
    await user.click(within(form).getByRole('radio', { name: 'Card' }))
    await user.click(within(form).getByRole('button', { name: 'Close bill · €48.00' }))

    await vi.waitFor(() => expect(billPost).toEqual({ lines: [{ dishId: 'd1', setMenuId: null, quantity: 2 }], paymentMethod: 'card' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Bill closed: €48.00')
  })

  it('flags waiting guests who could be seated now', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/floor?date=2026-11-10')

    await user.click(await screen.findByRole('button', { name: /Waitlist \(1\)\s*Space now/ }))
    const waitlist = await screen.findByRole('list', { name: 'Waitlist' })
    expect(within(waitlist).getByText('Ren Ito')).toBeInTheDocument()
    expect(within(waitlist).getByText('Space now')).toBeInTheDocument()

    // Booking from the waitlist starts a phone booking with what the guest already gave.
    await user.click(within(waitlist).getByRole('button', { name: 'Book' }))
    const form = await screen.findByRole('form', { name: 'Phone booking' })
    expect(within(form).getByLabelText('Name')).toHaveValue('Ren Ito')
    expect(within(form).getByLabelText('Email')).toHaveValue('ren@example.com')
    expect(within(form).getByLabelText('Where')).toHaveValue('counter')
  })

  it('tags a walk-in once, whether or not the party gave a name', async () => {
    day = [booking('w1', 'Walk-in', 'seated', { isWalkIn: true }), booking('w2', 'Ana Costa', 'seated', { isWalkIn: true, tables: ['T5'] })]
    await renderApp('/staff/floor?date=2026-11-10')

    const list = await screen.findByRole('table', { name: 'Bookings' })
    expect(within(within(list).getByRole('row', { name: /Walk-in/ })).getAllByText(/walk-in/i)).toHaveLength(1)
    const named = within(list).getByRole('row', { name: /Ana Costa/ })
    expect(within(named).getByText('walk-in')).toBeInTheDocument()
  })

  it('tells a narrow screen that the plan scrolls to the tatami rooms', async () => {
    server.use(
      http.get('/api/staff/floor', () =>
        HttpResponse.json({ date: '2026-11-10', bookings: [], resources: [...resources, { id: 'r9', code: 'Ume', area: 'tatami-room', seats: 8, x: 60, y: 6, width: 20, height: 20 }] }),
      ),
    )
    // A phone: the plan keeps its size and is wider than its frame.
    const wide = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(544)
    const narrow = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(343)
    try {
      await renderApp('/staff/floor?date=2026-11-10')
      expect(await screen.findByText('Scroll for the tatami rooms')).toBeInTheDocument()
    } finally {
      wide.mockRestore()
      narrow.mockRestore()
    }
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = await renderApp('/staff/floor?date=2026-11-10')
    await screen.findByRole('table', { name: 'Bookings' })

    await expectNoAxeViolations(container)
  })
})
