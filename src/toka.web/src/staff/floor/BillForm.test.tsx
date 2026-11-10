import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createQueryClient } from '../../app/queryClient'
import { expectNoAxeViolations } from '../../test/axe'
import { server } from '../../test/server'
import { BillForm } from './BillForm'
import type { FloorBooking } from './floorApi'

const eur = (amount: number) => ({ amount, currency: 'EUR' })
const dish = (id: string, en: string, price: number) => ({ id, name: { en, ja: '' }, description: { en: '', ja: '' }, grossPrice: eur(price), allergens: [], soldOut: false })

const menu = {
  sections: [
    { id: 's1', name: { en: 'Sashimi', ja: '' }, kind: 'food', dishes: [dish('d1', 'Sea bream', 24), dish('d2', 'Bluefin tuna', 30)] },
    { id: 's2', name: { en: 'Sweets', ja: '' }, kind: 'food', dishes: [dish('d3', 'Yuzu sorbet', 8)] },
  ],
  setMenus: [
    { id: 'm1', name: { en: 'Short kaiseki', ja: '' }, description: { en: '', ja: '' }, kind: 'kaiseki', grossPricePerGuest: eur(95), allergens: [], courses: [] },
  ],
}

const booking = { id: 'b2', guestName: 'Jan de Vries', partySize: 2, tables: ['T1'], area: 'dining-room' } as FloorBooking

function renderBill() {
  const onClosed = vi.fn()
  render(
    <QueryClientProvider client={createQueryClient()}>
      <BillForm booking={booking} onClosed={onClosed} onCancel={() => undefined} />
    </QueryClientProvider>,
  )
  return { onClosed }
}

describe('bill form', () => {
  let billPosts: unknown[]

  beforeEach(() => {
    billPosts = []
    server.use(
      http.get('/api/menu', () => HttpResponse.json(menu)),
      http.post('/api/staff/bookings/b2/bill', async ({ request }) => {
        billPosts.push(await request.json())
        return HttpResponse.json({ id: 'bill1', covers: 2, gross: eur(48), net: eur(44.04) })
      }),
    )
  })

  it('groups the menu under headings: set menus first, then each section in menu order', async () => {
    renderBill()
    const form = screen.getByRole('form', { name: 'Bill: Jan de Vries' })
    await within(form).findByRole('button', { name: 'Add Sea bream' })

    expect(within(form).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Set menus', 'Sashimi', 'Sweets'])
    expect(within(within(form).getByRole('list', { name: 'Set menus' })).getByRole('button', { name: 'Add Short kaiseki' })).toBeInTheDocument()
    expect(within(within(form).getByRole('list', { name: 'Sashimi' })).getByRole('button', { name: 'Add Bluefin tuna' })).toBeInTheDocument()
  })

  it('finds a dish by name and keeps what is already on the bill', async () => {
    const user = userEvent.setup()
    renderBill()
    const form = screen.getByRole('form', { name: 'Bill: Jan de Vries' })
    await user.click(await within(form).findByRole('button', { name: 'Add Yuzu sorbet' }))
    await user.click(within(form).getByRole('radio', { name: 'Cash' }))

    // Enter in the search field finds; it never closes the bill.
    const find = within(form).getByRole('searchbox', { name: 'Find a dish' })
    await user.type(find, 'bream{Enter}')
    expect(within(form).getByRole('button', { name: 'Add Sea bream' })).toBeInTheDocument()
    expect(within(form).queryByRole('button', { name: 'Add Yuzu sorbet' })).not.toBeInTheDocument()
    expect(within(form).queryByRole('heading', { name: 'Sweets' })).not.toBeInTheDocument()
    expect(within(form).queryByRole('heading', { name: 'Set menus' })).not.toBeInTheDocument()
    await user.click(within(form).getByRole('button', { name: 'Add Sea bream' }))

    await user.clear(find)
    await user.type(find, 'nothing like it')
    expect(within(form).getByText('No dish matches “nothing like it”.')).toBeInTheDocument()

    await user.clear(find)
    expect(within(form).getByLabelText('Yuzu sorbet quantity')).toHaveTextContent('1')
    expect(within(form).getByText('€32.00')).toBeInTheDocument()

    await user.click(within(form).getByRole('button', { name: /^Close bill · €/ }))
    await vi.waitFor(() =>
      expect(billPosts).toEqual([
        {
          lines: [
            { dishId: 'd1', setMenuId: null, quantity: 1 },
            { dishId: 'd3', setMenuId: null, quantity: 1 },
          ],
          paymentMethod: 'cash',
        },
      ]),
    )
  })

  it('says what is missing rather than keeping its button off', async () => {
    const user = userEvent.setup()
    renderBill()
    const form = screen.getByRole('form', { name: 'Bill: Jan de Vries' })
    await within(form).findByRole('button', { name: 'Add Sea bream' })

    await user.click(within(form).getByRole('button', { name: /^Close bill · €/ }))

    expect(within(form).getByRole('alert')).toHaveTextContent('Add at least one dish, and choose how they paid.')
    expect(within(form).getByLabelText('Find a dish')).toHaveFocus()
    expect(within(form).getByRole('group', { name: 'Paid by' })).toHaveAccessibleDescription('Choose how they paid.')
    expect(billPosts).toEqual([])
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = render(
      <QueryClientProvider client={createQueryClient()}>
        <BillForm booking={booking} onClosed={() => undefined} onCancel={() => undefined} />
      </QueryClientProvider>,
    )
    await screen.findByRole('button', { name: 'Add Sea bream' })

    await expectNoAxeViolations(container)
  })
})
