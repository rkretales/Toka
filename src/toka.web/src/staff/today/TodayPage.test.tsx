import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

function booking(id: string, name: string, time: string, status: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    reference: `TK-${id.toUpperCase()}`,
    area: 'dining-room',
    localTime: time,
    localEndTime: '23:00',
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

const ticket = (id: string, status: string, slotTime: string) => ({
  id,
  reference: `TO-${id.toUpperCase()}`,
  status,
  method: 'takeaway',
  slotTime,
  guestName: 'Kai Mori',
  guestPhone: '+00 600',
  address: '',
  notes: '',
  ageCheck: false,
  lines: [{ name: 'Bento', quantity: 1 }],
})

const event = (id: string, status: string, eventDate: string, overrides: Record<string, unknown> = {}) => ({
  id,
  reference: `TC-${id.toUpperCase()}`,
  status,
  eventDate,
  startTime: '12:00',
  guests: 20,
  guestName: 'Studio Nord',
  quoteTotal: null,
  paid: { amount: 0, currency: 'EUR' },
  balanceDueOn: eventDate,
  balanceOverdue: false,
  ...overrides,
})

describe('today', () => {
  let floorDates: (string | null)[]

  beforeEach(() => {
    // Tuesday 10 November 2026, 17:30 in Amsterdam.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-10T16:30:00Z') })
    floorDates = []
    server.use(
      http.get('/api/staff/floor', ({ request }) => {
        floorDates.push(new URL(request.url).searchParams.get('date'))
        return HttpResponse.json({
          date: '2026-11-10',
          resources: [],
          bookings: [
            booking('l1', 'Anna Lind', '12:30', 'completed', { partySize: 4 }),
            booking('d1', 'Sofia Rossi', '18:00', 'seated', { allergies: ['sesame'], tables: ['T5'] }),
            booking('d2', 'Clara Weber', '19:00', 'confirmed', { partySize: 3, tables: ['T2'] }),
            booking('d3', 'Haruto Sato', '18:30', 'confirmed', { area: 'counter', tables: [] }),
            booking('d4', 'Pieter Jansen', '18:00', 'cancelled', { partySize: 6 }),
          ],
        })
      }),
      http.get('/api/staff/service', () =>
        HttpResponse.json({
          date: '2026-11-10',
          services: [
            { service: 'lunch', bookings: 1, covers: 4 },
            { service: 'dinner', bookings: 3, covers: 7 },
          ],
          allergies: [{ localTime: '18:00', partySize: 2, tables: ['T5'], area: 'dining-room', allergies: ['sesame'], dietaryNotes: 'No raw fish' }],
        }),
      ),
      http.get('/api/staff/waitlist', () =>
        HttpResponse.json([
          { id: 'w1', name: 'Ren Ito', email: '', phone: '', service: 'Dinner', area: 'counter', partySize: 2, status: 'waiting', canSeatNow: true },
          { id: 'w2', name: 'Mia Berg', email: '', phone: '', service: 'Dinner', area: 'dining-room', partySize: 4, status: 'waiting', canSeatNow: false },
        ]),
      ),
      http.get('/api/staff/kitchen/orders', () => HttpResponse.json([ticket('a', 'placed', '19:30'), ticket('b', 'preparing', '18:15'), ticket('c', 'completed', '17:30')])),
      http.get('/api/staff/catering', () =>
        HttpResponse.json([
          event('e1', 'enquiry', '2026-11-20'),
          event('e2', 'confirmed', '2026-11-13', { balanceOverdue: true }),
          event('e3', 'balance-paid', '2026-11-30'),
        ]),
      ),
    )
  })

  afterEach(() => vi.useRealTimers())

  it('gives the host the day at a glance: covers by service, who is next and who has allergies', async () => {
    signInAs('Host')
    await renderApp('/staff')

    const service = await screen.findByRole('region', { name: 'Service' })
    expect(floorDates).toContain('2026-11-10')
    expect(within(service).getByText('Lunch').closest('div')).toHaveTextContent('Lunch4 covers1 booking')
    expect(within(service).getByText('Dinner').closest('div')).toHaveTextContent('Dinner7 covers3 bookings')
    expect(within(service).getByText('Waitlist').closest('div')).toHaveTextContent('Waitlist2 waiting1 can be seated now')

    const next = screen.getByRole('list', { name: 'Coming next' })
    expect(within(next).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('18:30Haruto Sato'),
      expect.stringContaining('19:00Clara Weber'),
    ])
    const allergies = screen.getByRole('list', { name: 'Allergies' })
    expect(within(allergies).getByRole('listitem')).toHaveTextContent('18:00T5 · 2 guestssesameNo raw fish')
    expect(screen.getByRole('link', { name: 'Open the floor' })).toHaveAttribute('href', '/staff/floor')
    // The kitchen and catering are not the host's to see.
    expect(screen.queryByRole('region', { name: 'Orders' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Catering' })).not.toBeInTheDocument()
  })

  it('says when the next order is late, as the kitchen does', async () => {
    signInAs('Kitchen')
    server.use(http.get('/api/staff/kitchen/orders', () => HttpResponse.json([ticket('a', 'preparing', '16:10'), ticket('b', 'placed', '19:30')])))
    await renderApp('/staff')

    const orders = await screen.findByRole('region', { name: 'Orders' })
    expect(await within(orders).findByText(/Next due 16:10/)).toHaveTextContent('Next due 16:10, TO-A · Late 80 min')
  })

  it('says how late a guest is, as the floor does', async () => {
    signInAs('Host')
    server.use(
      http.get('/api/staff/floor', () =>
        HttpResponse.json({ date: '2026-11-10', resources: [], bookings: [booking('e1', 'Ines Vidal', '15:20', 'confirmed'), booking('e2', 'Kai Berg', '17:10', 'confirmed')] }),
      ),
    )
    await renderApp('/staff')

    const next = await screen.findByRole('list', { name: 'Coming next' })
    expect(within(next).getByText(/Ines Vidal/).closest('li')).toHaveTextContent('Late 2 h 10')
    expect(within(next).getByText(/Kai Berg/).closest('li')).toHaveTextContent('Late 20 min')
  })

  it('gives the kitchen the covers, the allergies and its open orders, but not the floor', async () => {
    signInAs('Kitchen')
    await renderApp('/staff')

    const service = await screen.findByRole('region', { name: 'Service' })
    expect(await within(service).findByText('Dinner')).toBeInTheDocument()
    expect(within(service).getByText('Dinner').closest('div')).toHaveTextContent('Dinner7 covers3 bookings')
    expect(within(service).queryByText('Waitlist')).not.toBeInTheDocument()
    expect(within(service).queryByRole('link', { name: 'Open the floor' })).not.toBeInTheDocument()
    expect(await screen.findByRole('list', { name: 'Allergies' })).toHaveTextContent('sesame')
    expect(screen.queryByRole('list', { name: 'Coming next' })).not.toBeInTheDocument()
    expect(floorDates).toEqual([])

    const orders = await screen.findByRole('region', { name: 'Orders' })
    expect(await within(orders).findByText('New')).toBeInTheDocument()
    expect(within(orders).getByText('New').closest('div')).toHaveTextContent('New1')
    expect(within(orders).getByText('Preparing').closest('div')).toHaveTextContent('Preparing1')
    expect(orders).toHaveTextContent('Next due 18:15, TO-B')
  })

  it('gives the manager catering that needs a reply or a payment', async () => {
    signInAs('Manager')
    await renderApp('/staff')

    const catering = await screen.findByRole('region', { name: 'Catering' })
    expect(await within(catering).findByText('To quote')).toBeInTheDocument()
    expect(within(catering).getByText('To quote').closest('div')).toHaveTextContent('To quote1')
    expect(within(catering).getByText('Balance overdue').closest('div')).toHaveTextContent('Balance overdue1')
    expect(within(catering).getByRole('list', { name: 'Next 7 days' })).toHaveTextContent('Fri 13 NovStudio Nord, 20 guests')
    expect(screen.getByRole('region', { name: 'Service' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Orders' })).toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    signInAs('Manager')
    const { container } = await renderApp('/staff')
    const catering = await screen.findByRole('region', { name: 'Catering' })
    await within(catering).findByText('To quote')

    await expectNoAxeViolations(container)
  })
})
