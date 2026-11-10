import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pinToday } from '../../test/clock'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'

const eur = (amount: number) => ({ amount, currency: 'EUR' })
const forBooking = { reference: 'TK-7KQ2', date: '2026-11-12', time: '19:00', area: 'counter', partySize: 2, method: null, payBy: '2026-11-03T09:15:00Z' }

function payment(status: string) {
  return { id: 'p1', purpose: 'booking-deposit', amount: eur(100), refunded: eur(0), description: 'Deposit for TK-7KQ2', status, method: null, for: forBooking }
}

describe('pay page opened from an email', () => {
  // Today is Tuesday 3 November, so a hold that ends today shows only its time.
  beforeEach(() => pinToday())

  it('writes a hold that ends at midnight as the end of the day before, not 00:00', async () => {
    // Midnight in Amsterdam at the start of Wednesday 4 November.
    server.use(http.get('/api/payments/p1', () => HttpResponse.json({ ...payment('pending'), for: { ...forBooking, payBy: '2026-11-03T23:00:00Z' } })))
    await renderApp('/pay/p1')

    expect(await screen.findByText('Your table is held until the end of Tue 3 Nov. Pay by then to confirm it.')).toBeInTheDocument()
  })

  it('writes the refund deadline as the hold is written: the time, then the day', async () => {
    server.use(http.get('/api/payments/p1', () => HttpResponse.json({ ...payment('pending'), for: { ...forBooking, refundableUntil: '2027-09-07T16:00:00Z' } })))
    await renderApp('/pay/p1')

    // 18:00 in Amsterdam, two hours ahead of UTC in September.
    expect(await screen.findByText('Cancel before 18:00 on Tue 7 Sep and the deposit is refunded in full; after that it is kept.')).toBeInTheDocument()
  })

  it('says what the deposit is for, takes it, and says it is paid without needing the booking page', async () => {
    let status = 'pending'
    server.use(
      http.get('/api/payments/p1', () => HttpResponse.json(payment(status))),
      http.post('/api/payments/p1/approve', () => {
        status = 'approved'
        return HttpResponse.json(payment('approved'))
      }),
    )
    const user = userEvent.setup()
    await renderApp('/pay/p1')

    expect(await screen.findByText('Deposit for booking TK-7KQ2')).toBeInTheDocument()
    expect(screen.getByText('Thursday 12 November 2026, 19:00')).toBeInTheDocument()
    expect(screen.getByText('The counter, 2 guests')).toBeInTheDocument()
    expect(screen.getByText(/refunded in full/)).toBeInTheDocument()
    // How long the table is held, in the restaurant's time (Amsterdam, an hour ahead of UTC in November).
    expect(await screen.findByText('Your table is held until 10:15. Pay by then to confirm it.')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Card' }))
    await user.click(screen.getByRole('button', { name: 'Pay €100.00' }))

    expect(await screen.findByRole('heading', { name: 'Paid. Thank you' })).toBeInTheDocument()
    expect(screen.getByText('Your booking TK-7KQ2 is confirmed. The link to it is in the email we sent.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pay €100.00' })).not.toBeInTheDocument()
  })

  it('names the day a hold ends when it is not today', async () => {
    server.use(http.get('/api/payments/p1', () => HttpResponse.json({ ...payment('pending'), for: { ...forBooking, payBy: '2026-11-04T08:00:00Z' } })))
    await renderApp('/pay/p1')

    expect(await screen.findByText('Your table is held until 09:00 on Wed 4 Nov. Pay by then to confirm it.')).toBeInTheDocument()
  })

  it('turns into the expired page when paying is refused as too late, with focus on its heading', async () => {
    server.use(
      http.get('/api/payments/p1', () => HttpResponse.json(payment('pending'))),
      http.post('/api/payments/p1/approve', () => HttpResponse.json({ title: 'This payment request has expired.', status: 409, code: 'payment.expired' }, { status: 409 })),
    )
    const user = userEvent.setup()
    await renderApp('/pay/p1')

    await user.click(await screen.findByRole('radio', { name: 'Card' }))
    await user.click(screen.getByRole('button', { name: 'Pay €100.00' }))

    const heading = await screen.findByRole('heading', { name: 'This payment link has expired' })
    await vi.waitFor(() => expect(heading).toHaveFocus())
    // Nothing is held any more, so nothing is said about refunds or holding.
    expect(screen.queryByText(/refunded in full/)).not.toBeInTheDocument()
    expect(screen.queryByText(/held until/)).not.toBeInTheDocument()
  })

  it('does not offer to pay again for a payment already made', async () => {
    server.use(http.get('/api/payments/p1', () => HttpResponse.json(payment('approved'))))
    await renderApp('/pay/p1')

    expect(await screen.findByRole('heading', { name: 'Paid. Thank you' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Card' })).not.toBeInTheDocument()
  })

  it('says a lapsed link has expired and offers to book again', async () => {
    server.use(http.get('/api/payments/p1', () => HttpResponse.json(payment('expired'))))
    await renderApp('/pay/p1')

    expect(await screen.findByRole('heading', { name: 'This payment link has expired' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Book again' })).toHaveAttribute('href', '/book')
  })
})
