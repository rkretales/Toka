import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'

const eur = (amount: number) => ({ amount, currency: 'EUR' })
const onlineMenu = {
  sections: [
    {
      id: 's1',
      name: { en: 'Bento and platters', ja: '弁当' },
      kind: 'food',
      dishes: [
        { id: 'd1', name: { en: 'Salmon and roe bento', ja: '鮭いくら弁当' }, description: { en: '', ja: '' }, grossPrice: eur(26), allergens: ['fish'], soldOut: false },
        { id: 'd2', name: { en: 'Junmai daiginjo, bottle', ja: '純米大吟醸' }, description: { en: '', ja: '' }, grossPrice: eur(98), allergens: [], soldOut: false },
      ],
    },
  ],
  setMenus: [],
}

function basket(total: number, overrides: Record<string, unknown> = {}) {
  return {
    lines: [{ dishId: 'd1', kind: 'Dish', name: 'Salmon and roe bento', quantity: 2, unitPrice: eur(26), gross: eur(52) }],
    subtotal: eur(total),
    deliveryFee: eur(0),
    total: eur(total),
    minimumOrder: null,
    distanceKm: null,
    problems: [],
    requiresAgeCheck: false,
    ...overrides,
  }
}

describe('online ordering', () => {
  let submitted: { key: string | null; body: Record<string, unknown> }[]
  beforeEach(() => {
    submitted = []
    server.use(
      http.get('/api/menu', () => HttpResponse.json(onlineMenu)),
      http.post('/api/baskets/quote', () => HttpResponse.json(basket(52))),
      http.get('/api/fulfilment-slots', () => HttpResponse.json([{ time: '18:30', available: true, ordersLeft: 10 }, { time: '18:45', available: true, ordersLeft: 3 }])),
    )
  })

  async function fillOrder(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Add Salmon and roe bento' }))
    await user.click(screen.getByRole('button', { name: 'Add Salmon and roe bento' }))
    await user.click(screen.getByRole('radio', { name: 'Takeaway' }))
    await user.selectOptions(await screen.findByLabelText('Ready at'), '18:30')
    await user.type(screen.getByLabelText('Name'), 'Kai Mori')
    await user.type(screen.getByLabelText('Email'), 'kai@example.com')
    await user.type(screen.getByLabelText('Phone'), '+00 600')
  }

  it('shows what is in the basket at once, and says the total is being worked out until it is', async () => {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    server.use(
      http.post('/api/baskets/quote', async () => {
        await held
        return HttpResponse.json(basket(52))
      }),
    )
    const user = userEvent.setup()
    await renderApp('/order')

    await user.click(await screen.findByRole('button', { name: 'Add Salmon and roe bento' }))
    await user.click(screen.getByRole('button', { name: 'Add Salmon and roe bento' }))
    const basketForm = screen.getByRole('form', { name: 'Your order' })
    expect(within(basketForm).getByText('2 × Salmon and roe bento')).toBeInTheDocument()
    expect(within(basketForm).getByText('Working out the total…')).toBeInTheDocument()
    expect(within(basketForm).queryByText('Nothing yet. Add something from the menu.')).not.toBeInTheDocument()

    release()
    expect(await within(basketForm).findByText('€52.00', { selector: '[data-total]' })).toBeInTheDocument()
    expect(within(basketForm).queryByText('Working out the total…')).not.toBeInTheDocument()
  })

  it('says when the total could not be worked out, offers to try again, and goes there on ordering', async () => {
    let failing = true
    server.use(
      http.post('/api/baskets/quote', () => (failing ? HttpResponse.json({ title: 'Service Unavailable', status: 503 }, { status: 503 }) : HttpResponse.json(basket(52)))),
    )
    const user = userEvent.setup()
    await renderApp('/order')

    await fillOrder(user)
    const basketForm = screen.getByRole('form', { name: 'Your order' })
    const problem = await within(basketForm).findByText('We could not work out the total.')
    expect(within(basketForm).queryByText('Working out the total…')).not.toBeInTheDocument()
    // No price is offered until there is one.
    const order = within(basketForm).getByRole('button', { name: 'Order and pay' })
    await user.click(order)
    await vi.waitFor(() => expect(problem.closest('[tabindex="-1"]')).toHaveFocus())

    // Failing again, the message stays and focus goes back to Try again.
    await user.click(within(basketForm).getByRole('button', { name: 'Try again' }))
    // (A failed price check is retried twice by itself first, so this takes a few seconds.)
    await vi.waitFor(() => expect(within(basketForm).getByRole('button', { name: 'Try again' })).toHaveFocus(), { timeout: 8000 })
    expect(within(basketForm).getByText('We could not work out the total.')).toBeInTheDocument()

    // Working, focus goes on to the total it found.
    failing = false
    await user.click(within(basketForm).getByRole('button', { name: 'Try again' }))
    expect(await within(basketForm).findByText('€52.00', { selector: '[data-total]' })).toBeInTheDocument()
    await vi.waitFor(() => expect(within(basketForm).getByText('€52.00', { selector: '[data-total]' }).closest('[tabindex="-1"]')).toHaveFocus())
    expect(within(basketForm).getByRole('button', { name: 'Order and pay €52.00' })).toBeInTheDocument()
  })

  it('says it is ordering while the order is sent', async () => {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    server.use(
      http.post('/api/orders', async () => {
        await held
        return HttpResponse.json({ title: 'Service Unavailable', status: 503 }, { status: 503 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/order')

    await fillOrder(user)
    await screen.findByText('€52.00', { selector: '[data-total]' })
    await user.click(screen.getByRole('button', { name: 'Order and pay €52.00' }))

    const sending = await screen.findByRole('button', { name: 'Ordering…' })
    expect(sending).toHaveAttribute('aria-busy', 'true')
    expect(sending).toHaveFocus()
    release()
    await vi.waitFor(() => expect(screen.getByRole('alert')).toHaveFocus())
  })

  it('puts focus on what went wrong when an order is refused', async () => {
    server.use(http.post('/api/orders', () => HttpResponse.json({ title: 'Service Unavailable', status: 503 }, { status: 503 })))
    const user = userEvent.setup()
    await renderApp('/order')

    await fillOrder(user)
    await screen.findByText('€52.00', { selector: '[data-total]' })
    await user.click(screen.getByRole('button', { name: 'Order and pay €52.00' }))

    const alert = await screen.findByRole('alert')
    await vi.waitFor(() => expect(alert).toHaveFocus())
  })

  it('says a time that filled meanwhile at the time, with focus there', async () => {
    server.use(
      http.post('/api/orders', () =>
        HttpResponse.json({ status: 409, code: 'order.slot_full', title: 'That time is full. Please choose another.' }, { status: 409, headers: { 'Content-Type': 'application/problem+json' } }),
      ),
    )
    const user = userEvent.setup()
    await renderApp('/order')

    await fillOrder(user)
    await screen.findByText('€52.00', { selector: '[data-total]' })
    await user.click(screen.getByRole('button', { name: 'Order and pay €52.00' }))

    const readyAt = screen.getByLabelText('Ready at')
    await vi.waitFor(() => expect(readyAt).toHaveFocus())
    expect(readyAt).toHaveAttribute('aria-invalid', 'true')
    expect(readyAt).toHaveAccessibleDescription(/That time is now full/)
  })

  it('keeps the running total in reach while the guest is still choosing', async () => {
    const user = userEvent.setup()
    await renderApp('/order')
    expect(screen.queryByRole('link', { name: /Review order/ })).not.toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'Add Salmon and roe bento' }))

    const review = await screen.findByRole('link', { name: /Review order/ })
    expect(review).toHaveAttribute('href', '#basket')
    expect(review).toHaveTextContent('1 item · €52.00')
  })

  it('orders a takeaway with an idempotency key and the total the guest saw', async () => {
    server.use(
      http.post('/api/orders', async ({ request }) => {
        submitted.push({ key: request.headers.get('Idempotency-Key'), body: (await request.json()) as Record<string, unknown> })
        return HttpResponse.json({ id: 'o1', reference: 'TO-7KQ2', status: 'pending-payment', method: 'takeaway', slotTime: '18:30', total: eur(52), paymentId: 'p1', trackingToken: 'trk' }, { status: 201 })
      }),
      http.get('/api/payments/p1', () => HttpResponse.json({ id: 'p1', purpose: 'order', amount: eur(52), refunded: eur(0), description: 'Order TO-7KQ2', status: 'pending' })),
    )
    const user = userEvent.setup()
    await renderApp('/order')

    await fillOrder(user)
    expect(await screen.findByText('€52.00', { selector: '[data-total]' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Order and pay €52.00' }))

    expect(await screen.findByRole('heading', { name: 'Pay €52.00' })).toBeInTheDocument()
    expect(submitted).toHaveLength(1)
    expect(submitted[0].key).toMatch(/^[0-9a-f-]{36}$/)
    expect(submitted[0].body).toMatchObject({ method: 'takeaway', slot: '18:30', expectedTotal: 52, items: [{ dishId: 'd1', quantity: 2 }], guest: { name: 'Kai Mori' } })
  })

  it('shows the new basket when prices changed and lets the guest confirm it', async () => {
    server.use(
      http.post('/api/orders', () =>
        HttpResponse.json(
          { status: 409, code: 'order.basket_changed', title: 'Your basket has changed since you saw it. Please check it and order again.', basket: basket(56) },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    const user = userEvent.setup()
    await renderApp('/order')

    await fillOrder(user)
    await user.click(screen.getByRole('button', { name: 'Order and pay €52.00' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Your basket has changed')
    expect(within(alert).getByText(/€56.00/)).toBeInTheDocument()
  })

  it('says at the top when ordering is closed and when it opens, and still lets the guest fill a basket', async () => {
    // Monday 9 November 2026, 12:00 in Amsterdam: closed today, open tomorrow.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-09T11:00:00Z') })
    server.use(http.get('/api/fulfilment-slots', () => HttpResponse.json([{ time: '21:15', available: false, ordersLeft: 0 }])))
    try {
      const user = userEvent.setup()
      await renderApp('/order')

      const closed = await screen.findByRole('region', { name: 'We are not taking orders right now' })
      expect(closed).toHaveTextContent('You can order tomorrow, for that evening')
      await user.click(screen.getByRole('button', { name: 'Add Salmon and roe bento' }))
      expect(await screen.findByText('€52.00', { selector: '[data-total]' })).toBeInTheDocument()
      // The button says when ordering opens rather than offering to pay now.
      expect(screen.getByRole('button', { name: 'Ordering opens tomorrow' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Ordering opens tomorrow' })).toHaveAccessibleDescription(/We are not taking orders right now/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the basket when the page is reloaded, until the order is placed', async () => {
    const user = userEvent.setup()
    const first = await renderApp('/order')
    await user.click(await screen.findByRole('button', { name: 'Add Salmon and roe bento' }))
    first.unmount()

    await renderApp('/order')

    expect(await screen.findByRole('link', { name: /Review order/ })).toHaveTextContent('1 item')
  })

  it('names what is missing before ordering and moves focus to it', async () => {
    const user = userEvent.setup()
    await renderApp('/order')

    // Nothing in the basket: focus goes back up to the basket, however far down the button was.
    await user.click(await screen.findByRole('button', { name: /Order and pay/ }))
    expect(screen.getByText('Add something from the menu first.')).toHaveFocus()

    await user.click(await screen.findByRole('button', { name: 'Add Salmon and roe bento' }))
    await user.click(screen.getByRole('button', { name: /Order and pay/ }))

    expect(screen.getByRole('alert')).toHaveTextContent('Please check the highlighted fields.')
    expect(screen.getByLabelText('Street and number')).toHaveFocus()
    expect(screen.getByLabelText('Postcode')).toHaveAccessibleDescription('Enter the postcode.')
    expect(screen.getByLabelText('Phone')).toHaveAttribute('aria-invalid', 'true')
    expect(submitted).toEqual([])
  })

  it('waits for a postcode before saying it cannot be found', async () => {
    server.use(http.post('/api/baskets/quote', () => HttpResponse.json(basket(52, { problems: [{ code: 'order.unknown_postcode', message: 'We could not find that postcode.' }] }))))
    const user = userEvent.setup()
    await renderApp('/order')

    await user.click(await screen.findByRole('button', { name: 'Add Salmon and roe bento' }))
    expect(await screen.findByText('€52.00', { selector: '[data-total]' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Postcode'), '9999')
    expect(screen.queryByText('We could not find that postcode.')).not.toBeInTheDocument()
    expect(screen.getByText('Set by your postcode')).toBeInTheDocument()

    await user.tab()
    expect(await screen.findByText('We could not find that postcode.')).toBeInTheDocument()
    expect(screen.getByLabelText('Postcode')).toHaveAccessibleDescription('We could not find that postcode.')
  })

  it('asks for the age confirmation when the basket has alcohol', async () => {
    server.use(http.post('/api/baskets/quote', () => HttpResponse.json(basket(98, { requiresAgeCheck: true }))))
    const user = userEvent.setup()
    await renderApp('/order')

    await user.click(await screen.findByRole('button', { name: 'Add Junmai daiginjo, bottle' }))

    expect(await screen.findByRole('checkbox', { name: /I am 18 or over/ })).toBeInTheDocument()
  })

  it('tracks the order status', async () => {
    server.use(
      http.get('/api/orders/track/trk', () =>
        HttpResponse.json({ reference: 'TO-7KQ2', status: 'preparing', method: 'takeaway', date: '2026-11-04', slotTime: '18:30', lines: [{ name: 'Salmon and roe bento', quantity: 2, gross: eur(52) }], total: eur(52), paymentId: null }),
      ),
    )
    await renderApp('/order/trk')

    expect(await screen.findByRole('heading', { name: 'Order TO-7KQ2' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Being prepared')
  })
})
