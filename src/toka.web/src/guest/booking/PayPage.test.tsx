import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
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
