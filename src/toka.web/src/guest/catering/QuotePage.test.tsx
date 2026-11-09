import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import i18n from '../../app/i18n'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'

const eur = (amount: number) => ({ amount, currency: 'EUR' })
const quote = (overrides: Record<string, unknown> = {}) => ({
  reference: 'TC-7KQ2MN',
  status: 'quoted',
  eventDate: '2026-11-20',
  startTime: '12:00',
  guests: 20,
  address: 'Harbour Hall, Quay 4',
  guestName: 'Hana Ito',
  language: 'en',
  version: {
    number: 2,
    guests: 20,
    lines: [
      { name: 'Sushi platters', quantity: 20, unitPrice: eur(38), gross: eur(760) },
      { name: 'Delivery and set-up', quantity: 1, unitPrice: eur(60), gross: eur(60) },
    ],
    total: eur(820),
    vat: eur(67.7),
    note: 'Trays collected the next morning.',
    expiresAt: '2026-11-17T09:00:00Z',
  },
  deposit: eur(246),
  depositPaid: eur(0),
  balancePaid: eur(0),
  balance: eur(820),
  balanceDueOn: '2026-11-13',
  canAccept: true,
  canPayBalance: false,
  canChangeGuests: false,
  canCancel: true,
  refundIfCancelled: eur(0),
  ...overrides,
})

describe('catering quote', () => {
  it('shows the latest version and accepts it with the deposit', async () => {
    server.use(
      http.get('/api/catering/quotes/tok', () => HttpResponse.json(quote())),
      http.post('/api/catering/quotes/tok/accept', () => HttpResponse.json({ paymentId: 'p9', amount: eur(246) })),
      http.get('/api/payments/p9', () => HttpResponse.json({ id: 'p9', purpose: 'catering-deposit', amount: eur(246), refunded: eur(0), description: 'Catering deposit TC-7KQ2MN', status: 'pending' })),
    )
    const user = userEvent.setup()
    await renderApp('/catering/quote/tok')

    expect(await screen.findByRole('heading', { name: 'Quote TC-7KQ2MN' })).toBeInTheDocument()
    expect(screen.getByText('Version 2')).toBeInTheDocument()
    expect(screen.getByRole('row', { name: /Sushi platters 20 €38.00 €760.00/ })).toBeInTheDocument()
    expect(screen.getByText('€820.00', { selector: '[data-total]' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Accept and pay the €246.00 deposit' }))

    expect(await screen.findByRole('heading', { name: 'Pay €246.00' })).toBeInTheDocument()
  })

  it('says when a quote has expired', async () => {
    server.use(http.get('/api/catering/quotes/tok', () => HttpResponse.json(quote({ status: 'expired', canAccept: false }))))
    await renderApp('/catering/quote/tok')

    expect(await screen.findByRole('status')).toHaveTextContent('This quote has expired')
    // Said first, with the way on beside it.
    expect(screen.getByRole('link', { name: 'Request a new quote' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Accept/ })).not.toBeInTheDocument()
  })

  it('lets a confirmed client pay the balance, change the guest count and see what cancelling refunds', async () => {
    let patched: unknown = null
    const confirmed = quote({ status: 'confirmed', canAccept: false, canPayBalance: true, canChangeGuests: true, depositPaid: eur(246), balance: eur(574), refundIfCancelled: eur(246) })
    server.use(
      http.get('/api/catering/quotes/tok', () => HttpResponse.json(confirmed)),
      http.patch('/api/catering/quotes/tok', async ({ request }) => {
        patched = await request.json()
        return HttpResponse.json({ ...confirmed, guests: 25 })
      }),
      http.post('/api/catering/quotes/tok/balance', () => HttpResponse.json({ paymentId: 'p10', amount: eur(574) })),
      http.get('/api/payments/p10', () => HttpResponse.json({ id: 'p10', purpose: 'catering-balance', amount: eur(574), refunded: eur(0), description: 'Catering balance TC-7KQ2MN', status: 'pending' })),
    )
    const user = userEvent.setup()
    await renderApp('/catering/quote/tok')

    await user.click(await screen.findByRole('button', { name: 'Cancel the event' }))
    expect(screen.getByRole('group', { name: 'Cancel this event?' })).toHaveTextContent('€246.00 will be refunded')
    await user.click(screen.getByRole('button', { name: 'Keep the event' }))

    await user.clear(screen.getByLabelText('Guests'))
    await user.type(screen.getByLabelText('Guests'), '25')
    await user.click(screen.getByRole('button', { name: 'Update the guest count' }))
    await vi.waitFor(() => expect(patched).toEqual({ guests: 25 }))

    await user.click(screen.getByRole('button', { name: 'Pay the €574.00 balance' }))
    expect(await screen.findByRole('heading', { name: 'Pay €574.00' })).toBeInTheDocument()
  })

  it('says a refused guest change in Japanese on the Japanese site, and takes focus there', async () => {
    const confirmed = quote({ status: 'confirmed', canAccept: false, canPayBalance: true, canChangeGuests: true, depositPaid: eur(246), balance: eur(574), refundIfCancelled: eur(246), language: 'ja' })
    server.use(
      http.get('/api/catering/quotes/tok', () => HttpResponse.json(confirmed)),
      http.patch('/api/catering/quotes/tok', () =>
        HttpResponse.json({ status: 409, code: 'catering.too_late_to_change', title: 'The guest count can change until 72 hours before the event. Please call us.' }, { status: 409, headers: { 'Content-Type': 'application/problem+json' } }),
      ),
    )
    await i18n.changeLanguage('ja')
    try {
      const user = userEvent.setup()
      await renderApp('/catering/quote/tok')

      const guests = await screen.findByLabelText('人数')
      await user.clear(guests)
      await user.type(guests, '25')
      await user.click(screen.getByRole('button', { name: '人数を変更する' }))

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('人数の変更はイベントの72時間前までです。')
      expect(alert).toHaveFocus()
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('says a cancelled event where focus lands, once the cancel goes through', async () => {
    let cancelled = false
    server.use(
      http.get('/api/catering/quotes/tok', () => HttpResponse.json(cancelled ? quote({ status: 'cancelled', canAccept: false, canCancel: false }) : quote())),
      http.delete('/api/catering/quotes/tok', () => {
        cancelled = true
        return HttpResponse.json({ refunded: eur(0) })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/catering/quote/tok')

    await user.click(await screen.findByRole('button', { name: 'Cancel the event' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel' }))

    const note = await screen.findByText('This event is cancelled. Any refund due goes back to the card you paid with.')
    await vi.waitFor(() => expect(note).toHaveFocus())
  })

  it('closes the cancel question when the guest goes on to change the count instead', async () => {
    const confirmed = quote({ status: 'confirmed', canAccept: false, canPayBalance: true, canChangeGuests: true, depositPaid: eur(246), balance: eur(574), refundIfCancelled: eur(246) })
    server.use(
      http.get('/api/catering/quotes/tok', () => HttpResponse.json(confirmed)),
      http.delete('/api/catering/quotes/tok', () => HttpResponse.json({ status: 409, code: 'catering.too_late_to_cancel', title: 'Too late to cancel.' }, { status: 409, headers: { 'Content-Type': 'application/problem+json' } })),
      http.patch('/api/catering/quotes/tok', () => HttpResponse.json({ ...confirmed, guests: 25, version: { ...confirmed.version, number: 3 } })),
    )
    const user = userEvent.setup()
    await renderApp('/catering/quote/tok')

    await user.click(await screen.findByRole('button', { name: 'Cancel the event' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel' }))
    await screen.findByRole('alert')

    await user.clear(screen.getByLabelText('Guests'))
    await user.type(screen.getByLabelText('Guests'), '25')
    expect(screen.queryByRole('group', { name: 'Cancel this event?' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel the event' })).toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    server.use(http.get('/api/catering/quotes/tok', () => HttpResponse.json(quote())))
    const { container } = await renderApp('/catering/quote/tok')
    await screen.findByRole('heading', { name: 'Quote TC-7KQ2MN' })

    await expectNoAxeViolations(container)
  })
})
