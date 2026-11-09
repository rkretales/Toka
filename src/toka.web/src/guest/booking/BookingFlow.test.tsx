import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../app/i18n'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'

const eur = (amount: number) => ({ amount, currency: 'EUR' })
const times = ['18:00', '18:15', '18:30'].map((time, i) => ({ time, service: 'Dinner', available: i !== 1, seatsLeft: null }))

function managed(overrides: Record<string, unknown> = {}) {
  return {
    reference: 'TK-7KQ2',
    area: 'dining-room',
    status: 'confirmed',
    startsAt: '2026-11-10T17:30:00Z',
    localDate: '2026-11-10',
    localTime: '18:30',
    partySize: 2,
    guestName: 'Mika Tanaka',
    occasion: 'Birthday',
    allergies: [],
    dietaryNotes: '',
    seatingPreference: '',
    depositDue: eur(0),
    depositPaid: eur(0),
    depositLockAt: '2026-11-08T17:30:00Z',
    paymentId: null,
    ...overrides,
  }
}

const problem = (status: number, code: string, title: string) =>
  HttpResponse.json({ status, code, title }, { status, headers: { 'Content-Type': 'application/problem+json' } })

async function fillBooking(user: ReturnType<typeof userEvent.setup>, area: RegExp) {
  await user.click(await screen.findByRole('radio', { name: area }))
  await user.click(await screen.findByRole('button', { name: 'Tuesday 10 November 2026' }))
  await user.selectOptions(screen.getByLabelText('Guests'), '2')
  await user.click(await screen.findByRole('radio', { name: /^18:30/ }))
  await user.type(screen.getByLabelText('Name'), 'Mika Tanaka')
  await user.type(screen.getByLabelText('Email'), 'mika@example.com')
}

describe('guest booking flow', () => {
  afterEach(() => i18n.changeLanguage('en'))

  it('books a dining room table and lands on the booking page', async () => {
    let posted: Record<string, unknown> | undefined
    server.use(
      http.get('/api/availability', () => HttpResponse.json(times)),
      http.post('/api/bookings', async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ id: 'b1', reference: 'TK-7KQ2', area: 'dining-room', status: 'confirmed', startsAt: '2026-11-10T17:30:00Z', partySize: 2, depositDue: eur(0), manageToken: 'tok', paymentId: null }, { status: 201 })
      }),
      http.get('/api/bookings/manage/tok', () => HttpResponse.json(managed())),
    )
    const user = userEvent.setup()
    await renderApp('/book')

    await fillBooking(user, /dining room/i)
    expect(screen.getByRole('radio', { name: '18:15' })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: 'Sesame' }))
    await user.click(screen.getByRole('button', { name: 'Book' }))

    expect(await screen.findByRole('heading', { name: 'You are booked' })).toBeInTheDocument()
    expect(screen.getByText('TK-7KQ2')).toBeInTheDocument()
    expect(screen.getByText('Confirmed')).toBeInTheDocument()
    expect(posted).toMatchObject({ area: 'dining-room', date: '2026-11-10', time: '18:30', partySize: 2, language: 'en', allergies: ['sesame'], guest: { name: 'Mika Tanaka', email: 'mika@example.com' } })
  })

  it('warns before booking the counter with a seafood allergy', async () => {
    server.use(http.get('/api/availability', () => HttpResponse.json(times)))
    const user = userEvent.setup()
    await renderApp('/book')

    await user.click(await screen.findByRole('radio', { name: /counter/i }))
    await user.click(screen.getByRole('checkbox', { name: 'Fish' }))

    expect(screen.getByRole('alert')).toHaveTextContent(/cannot cater for fish, crustacean or mollusc allergies at the counter/i)
    expect(screen.getByRole('button', { name: 'Book and pay deposit' })).toBeDisabled()
  })

  it('shows why the server refused, for example when the time was just taken', async () => {
    server.use(
      http.get('/api/availability', () => HttpResponse.json(times)),
      http.post('/api/bookings', () => problem(409, 'booking.capacity_taken', 'That time has just been taken. Please choose another.')),
    )
    const user = userEvent.setup()
    await renderApp('/book')

    await fillBooking(user, /dining room/i)
    await user.click(screen.getByRole('button', { name: 'Book' }))

    // Said at the times, which are fetched afresh, with focus there and the taken time cleared.
    const timeGroup = await screen.findByRole('radiogroup', { name: 'Time' })
    expect(timeGroup).toHaveAccessibleDescription('That time was just taken. Please choose another; the times below are up to date.')
    await vi.waitFor(() => expect(timeGroup).toContainElement(document.activeElement as HTMLElement))
    expect(within(timeGroup).getByRole('radio', { name: /^18:30/ })).not.toBeChecked()
  })

  it('names what is missing before asking the server, marks each field and moves focus to the first', async () => {
    let posts = 0
    server.use(
      http.get('/api/availability', () => HttpResponse.json(times)),
      http.post('/api/bookings', () => {
        posts++
        return problem(500, 'server.error', 'An error occurred while processing your request.')
      }),
    )
    const user = userEvent.setup()
    await renderApp('/book')
    await screen.findByRole('button', { name: 'Tuesday 10 November 2026' })

    await user.click(screen.getByRole('button', { name: 'Book' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Please check the highlighted fields.')
    expect(screen.getByRole('group', { name: 'Date' })).toHaveAccessibleDescription('Choose a date.')
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Enter your name.')
    expect(screen.getByRole('grid')).toContainElement(document.activeElement as HTMLElement)

    await user.click(screen.getByRole('button', { name: 'Tuesday 10 November 2026' }))
    await user.click(await screen.findByRole('radio', { name: /^18:30/ }))
    await user.type(screen.getByLabelText('Email'), 'mika@')
    await user.click(screen.getByRole('button', { name: 'Book' }))

    expect(screen.getByLabelText('Name')).toHaveFocus()
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Enter an email address like name@example.com.')
    expect(posts).toBe(0)

    // Fixed as they type: the message goes as soon as the field is right.
    await user.type(screen.getByLabelText('Name'), 'Mika Tanaka')
    expect(screen.getByLabelText('Name')).not.toHaveAttribute('aria-invalid')
  })

  it('never shows a server fault in English on the Japanese site', async () => {
    server.use(
      http.get('/api/availability', () => HttpResponse.json(times)),
      http.post('/api/bookings', () => problem(500, 'server.error', 'An error occurred while processing your request.')),
    )
    const user = userEvent.setup()
    await renderApp('/book')
    await fillBooking(user, /dining room/i)
    await i18n.changeLanguage('ja')

    await user.click(screen.getByRole('button', { name: '予約する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('エラーが発生しました。しばらくしてからもう⁠一度お試しください。')
  })

  it('takes a deposit on the simulated pay page, then shows the confirmed booking', async () => {
    let approved = false
    server.use(
      http.get('/api/availability', () => HttpResponse.json(times.map((t) => ({ ...t, seatsLeft: 8 })))),
      http.post('/api/bookings', () =>
        HttpResponse.json({ id: 'b1', reference: 'TK-7KQ2', area: 'counter', status: 'pending-payment', startsAt: '2026-11-10T17:30:00Z', partySize: 2, depositDue: eur(100), manageToken: 'tok', paymentId: 'p1' }, { status: 201 }),
      ),
      http.get('/api/payments/p1', () => HttpResponse.json({ id: 'p1', purpose: 'booking-deposit', amount: eur(100), description: 'Deposit for booking TK-7KQ2', status: approved ? 'approved' : 'pending' })),
      http.post('/api/payments/p1/approve', () => {
        approved = true
        return HttpResponse.json({ status: 'approved' })
      }),
      http.get('/api/bookings/manage/tok', () => HttpResponse.json(managed({ area: 'counter', depositDue: eur(100), depositPaid: approved ? eur(100) : eur(0), status: approved ? 'confirmed' : 'pending-payment' }))),
    )
    const user = userEvent.setup()
    await renderApp('/book')

    await fillBooking(user, /counter/i)
    expect(screen.getByText(/deposit of €100.00/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Book and pay deposit' }))

    expect(await screen.findByRole('heading', { name: 'Pay €100.00' })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Card' }))
    await user.click(screen.getByRole('button', { name: 'Pay €100.00' }))

    expect(await screen.findByText('Confirmed')).toBeInTheDocument()
    expect(screen.getByText(/€100.00 deposit paid/)).toBeInTheDocument()
  })

  it('changes a booking: says when nothing changed, then closes the form and says what did', async () => {
    let patched: unknown
    server.use(
      http.get('/api/bookings/manage/tok', () => HttpResponse.json(managed({ localDate: '2026-11-10', localTime: '18:30', partySize: patched ? 3 : 2 }))),
      http.get('/api/availability', () => HttpResponse.json(times)),
      http.patch('/api/bookings/manage/tok', async ({ request }) => {
        patched = await request.json()
        return HttpResponse.json({ booking: managed({ partySize: 3 }), depositChange: { due: eur(0), refund: eur(0) } })
      }),
      http.delete('/api/bookings/manage/tok', () => HttpResponse.json({ status: 'cancelled', refunded: eur(0) })),
    )
    const user = userEvent.setup()
    await renderApp('/booking/tok')
    await user.click(await screen.findByRole('button', { name: 'Change booking' }))

    const save = await screen.findByRole('button', { name: 'Save changes' })
    await user.click(save)
    const nothing = screen.getByText(/Nothing has changed yet/)
    expect(nothing).toHaveAttribute('role', 'status')
    // Said under the button, so the button just pressed stays where it was.
    expect(save.compareDocumentPosition(nothing) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(patched).toBeUndefined()

    await user.selectOptions(screen.getByLabelText('Guests'), '3')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Your booking is changed.')).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
    expect(patched).toMatchObject({ partySize: 3 })

    // Cancelled afterwards, the earlier "changed" note goes.
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await user.click(within(screen.getByRole('group', { name: 'Cancel this booking?' })).getByRole('button', { name: 'Yes, cancel' }))
    expect(await screen.findByText(/Your booking is cancelled/)).toBeInTheDocument()
    expect(screen.queryByText('Your booking is changed.')).not.toBeInTheDocument()
  })

  it('cancels from the booking page and states the refund', async () => {
    let cancelled = false
    server.use(
      http.get('/api/bookings/manage/tok', () => HttpResponse.json(managed({ status: cancelled ? 'cancelled' : 'confirmed', depositPaid: eur(100), depositDue: eur(100) }))),
      http.delete('/api/bookings/manage/tok', () => {
        cancelled = true
        return HttpResponse.json({ status: 'cancelled', refunded: eur(100) })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/booking/tok')

    await user.click(await screen.findByRole('button', { name: 'Cancel booking' }))
    expect(screen.getByText('Cancel this booking?')).toHaveFocus()
    const confirm = screen.getByRole('group', { name: 'Cancel this booking?' })
    await user.click(within(confirm).getByRole('button', { name: 'Yes, cancel' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Your booking is cancelled. We are refunding €100.00.')
    expect(await screen.findByText('Cancelled')).toBeInTheDocument()
  })

  it('is available in Japanese', async () => {
    server.use(http.get('/api/availability', () => HttpResponse.json(times)))
    await i18n.changeLanguage('ja')
    await renderApp('/book')

    expect(await screen.findByRole('heading', { name: 'ご予約' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /カウンター/ })).toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    server.use(http.get('/api/availability', () => HttpResponse.json(times)))
    const user = userEvent.setup()
    const { container } = await renderApp('/book')
    await fillBooking(user, /dining room/i)

    await expectNoAxeViolations(container)
  })
})
