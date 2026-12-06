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
    expect(within(service).getByText('Lunch', { selector: 'dt' }).closest('div')).toHaveTextContent('Lunch4 covers1 booking')
    expect(within(service).getByText('Dinner', { selector: 'dt' }).closest('div')).toHaveTextContent('Dinner7 covers3 bookings')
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

  it('sets the covers on the half hour, says how much of the house a service fills, and lists dietary notes', async () => {
    signInAs('Host')
    server.use(
      http.get('/api/staff/floor', () =>
        HttpResponse.json({
          date: '2026-11-10',
          resources: [
            { id: 'r1', code: 'T1', area: 'dining-room', seats: 2, x: 6, y: 6, width: 8, height: 8 },
            { id: 'r7', code: 'T7', area: 'dining-room', seats: 4, x: 40, y: 6, width: 12, height: 8 },
          ],
          bookings: [
            booking('d1', 'Sofia Rossi', '18:10', 'seated'),
            booking('d2', 'Camille Laurent', '19:00', 'confirmed', { partySize: 3, tables: ['T7'], dietaryNotes: 'Pescatarian' }),
          ],
        }),
      ),
    )
    await renderApp('/staff')

    // 18:10 counts in the 18:00 half hour, and the empty half hour between keeps its place.
    const pacing = await screen.findByRole('list', { name: 'Covers by arrival time' })
    expect(within(pacing).getAllByRole('listitem').map((item) => item.querySelector('.sr-only')?.textContent)).toEqual(['18:00, 2 covers', '18:30, 0 covers', '19:00, 3 covers'])
    // Six seats at the tables and eight at the counter.
    const service = screen.getByRole('region', { name: 'Service' })
    expect(within(service).getByText('Dinner', { selector: 'dt' }).closest('div')).toHaveTextContent('Dinner7 covers3 bookings7 / 14 seats')
    // The bar's empty part is bounded by an edge that can be seen, never a fill a shade off the card.
    const track = within(service).getByText('Dinner', { selector: 'dt' }).closest('div')!.querySelector('[data-capacity-track]')
    expect(track).toHaveClass('border', 'border-field-edge')
    expect(track).not.toHaveClass('bg-surface')
    expect(within(screen.getByRole('list', { name: 'Dietary notes' })).getByRole('listitem')).toHaveTextContent('19:00T7 · 3 guests · Pescatarian')
  })

  it('names each service under its own run of the chart, with its first and last half hour', async () => {
    signInAs('Host')
    const at = (id: string, time: string) => booking(id, `Guest ${id}`, time, 'confirmed')
    server.use(
      http.get('/api/staff/floor', () =>
        HttpResponse.json({ date: '2026-11-10', resources: [], bookings: [at('l1', '12:00'), at('l2', '13:00'), at('d1', '17:00'), at('d2', '18:00'), at('d3', '19:00'), at('d4', '20:30')] }),
      ),
    )
    await renderApp('/staff')

    const pacing = await screen.findByRole('list', { name: 'Covers by arrival time' })
    const columns = within(pacing).getAllByRole('listitem')
    expect(columns).toHaveLength(11)
    // Lunch and dinner are named where each begins, and one rule stands in the break between them.
    expect([...pacing.querySelectorAll('[data-service-name]')].map((name) => name.textContent)).toEqual(['Lunch', 'Dinner'])
    expect(pacing.querySelectorAll('[data-service-break]')).toHaveLength(1)
    expect(columns[3].querySelector('[data-service-break]')).not.toBeNull()
    // Each service's first and last half hour is named, 20:30 included; 20:00 beside it gives way.
    expect([...pacing.querySelectorAll('[data-time-label]')].map((label) => label.textContent)).toEqual(['12:00', '13:00', '17:00', '18:00', '19:00', '20:30'])
    // One tick style along the axis: an hour between (19:00) is set exactly as a service's first and last half hour are.
    const labelStyles = new Set([...pacing.querySelectorAll('[data-time-label]')].map((label) => label.className))
    expect(labelStyles.size).toBe(1)
    expect([...labelStyles][0]).toContain('font-medium')
    expect([...labelStyles][0]).not.toContain('text-muted')
  })

  it('folds catering to one line when there is nothing to quote, chase or serve', async () => {
    signInAs('Manager')
    server.use(http.get('/api/staff/catering', () => HttpResponse.json([event('e3', 'balance-paid', '2026-11-30')])))
    await renderApp('/staff')

    // Once the events are in, the panel is replaced by its one-line form.
    await screen.findByText('Nothing to quote, no balance overdue and no events in the next 7 days.')
    const catering = screen.getByRole('region', { name: 'Catering' })
    expect(within(catering).getByRole('link', { name: 'Open catering' })).toHaveAttribute('href', '/staff/catering')
    expect(within(catering).queryByText('To quote')).not.toBeInTheDocument()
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
    expect(await within(service).findByText('Dinner', { selector: 'dt' })).toBeInTheDocument()
    expect(within(service).getByText('Dinner', { selector: 'dt' }).closest('div')).toHaveTextContent('Dinner7 covers3 bookings')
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
