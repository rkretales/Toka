import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const eur = (amount: number) => ({ amount, currency: 'EUR' })

const event = {
  id: 'e1',
  reference: 'TC-7KQ2MN',
  status: 'quoted',
  eventDate: '2026-11-20',
  startTime: '12:00',
  guests: 20,
  guestName: 'Hana Ito',
  quoteTotal: eur(820),
  paid: eur(0),
  balanceDueOn: '2026-11-13',
  balanceOverdue: false,
  address: 'Harbour Hall, Quay 4',
  packageId: null,
  guestEmail: 'hana@example.com',
  guestPhone: '+00 800',
  guestId: null,
  message: '',
  depositPaid: eur(0),
  balancePaid: eur(0),
  refunded: eur(0),
  versions: [
    {
      number: 1,
      guests: 20,
      sentAt: '2026-11-04T09:30:00Z',
      expiresAt: '2026-11-18T09:30:00Z',
      gross: eur(820),
      net: eur(752.29),
      vat: eur(67.71),
      cost: null,
      foodCostPercent: null,
      note: '',
      lines: [],
    },
  ],
}

describe('a catering event', () => {
  it('writes its dates out the way the rest of the staff app does', async () => {
    signInAs('Manager')
    server.use(
      http.get('/api/staff/catering/e1', () => HttpResponse.json(event)),
      http.get('/api/staff/catering/packages', () => HttpResponse.json([])),
    )
    await renderApp('/staff/catering/e1')

    expect(await screen.findByRole('heading', { name: 'TC-7KQ2MN · Hana Ito' })).toBeInTheDocument()
    expect(screen.getByText(/^Quoted ·/)).toHaveTextContent('Quoted · Fri 20 Nov 2026 12:00 · 20 guests')
    const version = screen.getByRole('table', { name: 'Version 1' })
    expect(within(version).getByText(/sent/)).toHaveTextContent('sent Wed 4 Nov 2026')
    expect(screen.queryByText(/2026-11/)).not.toBeInTheDocument()
  })
})
