import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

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

describe('staff catering', () => {
  it('lists the pipeline and builds a quote from the requested package', async () => {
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
    await user.type(within(builder).getByLabelText('Line 2 name'), 'Delivery and set-up')
    await user.type(within(builder).getByLabelText('Line 2 price'), '60')
    await user.selectOptions(within(builder).getByLabelText('Line 2 VAT'), 'delivery-fee')
    await user.click(within(builder).getByRole('button', { name: 'Send quote' }))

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
      http.get('/api/staff/catering/e1', () => HttpResponse.json({ ...detail, status: 'balance-paid' })),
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
  })

  it('has no detectable accessibility violations', async () => {
    signInAs('Manager')
    server.use(http.get('/api/staff/catering', () => HttpResponse.json([row])))
    const { container } = await renderApp('/staff/catering')
    await screen.findByRole('link', { name: 'TC-7KQ2MN' })

    await expectNoAxeViolations(container)
  })
})
