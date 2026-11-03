import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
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
    expect(screen.queryByRole('button', { name: /Accept/ })).not.toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    server.use(http.get('/api/catering/quotes/tok', () => HttpResponse.json(quote())))
    const { container } = await renderApp('/catering/quote/tok')
    await screen.findByRole('heading', { name: 'Quote TC-7KQ2MN' })

    await expectNoAxeViolations(container)
  })
})
