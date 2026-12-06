import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const ticket = (id: string, reference: string, status: string, method = 'takeaway', overrides: Record<string, unknown> = {}) => ({
  id,
  reference,
  status,
  method,
  slotTime: '18:30',
  guestName: 'Kai Mori',
  guestPhone: '+00 600',
  address: method === 'delivery' ? 'Lantern Lane 3, 1002' : '',
  notes: '',
  ageCheck: false,
  lines: [{ name: 'Salmon and roe bento', quantity: 2 }],
  ...overrides,
})

describe('kitchen screen', () => {
  it('shows tickets by stage and moves one on', async () => {
    signInAs('Kitchen')
    const posts: { id: string; body: unknown }[] = []
    server.use(
      http.get('/api/staff/kitchen/orders', () =>
        HttpResponse.json([ticket('o1', 'TO-AAAA', 'placed', 'delivery', { ageCheck: true }), ticket('o2', 'TO-BBBB', 'preparing')]),
      ),
      http.post('/api/staff/orders/:id/status', async ({ params, request }) => {
        posts.push({ id: params.id as string, body: await request.json() })
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/kitchen')

    const incoming = await screen.findByRole('region', { name: /New/ })
    // The board says it is being fed, beside the count of open orders.
    expect(screen.getByRole('status')).toHaveTextContent('Live')
    expect(screen.getByText('2 open orders')).toBeInTheDocument()
    const first = within(incoming).getByRole('article', { name: 'TO-AAAA' })
    expect(first).toHaveTextContent('2 × Salmon and roe bento')
    expect(first).toHaveTextContent('Check ID: alcohol')
    expect(first).toHaveTextContent('Lantern Lane 3, 1002')
    const cooking = within(screen.getByRole('region', { name: /Preparing/ })).getByRole('article', { name: 'TO-BBBB' })
    // How an order goes out is drawn at one weight either way: Takeaway is never the faint pill beside Delivery.
    expect(first.querySelector('[data-method="delivery"]')).toHaveClass('border-info', 'bg-info-soft')
    expect(cooking.querySelector('[data-method="takeaway"]')).toHaveClass('border-muted', 'bg-surface')
    // The next step is the action key (warm stone in dark), not raw ink, which is a near-white block there.
    expect(within(first).getByRole('button', { name: 'Accept' })).toHaveClass('bg-action', 'text-action-fg', 'border-action-edge')

    await user.click(within(first).getByRole('button', { name: 'Accept' }))

    await vi.waitFor(() => expect(posts).toEqual([{ id: 'o1', body: { status: 'accepted' } }]))
  })

  it('marks a ticket that is past its time and not yet ready, in words', async () => {
    // 18:42 in Amsterdam on Tuesday 10 November 2026.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-10T17:42:00Z') })
    signInAs('Kitchen')
    server.use(
      http.get('/api/staff/kitchen/orders', () =>
        HttpResponse.json([ticket('o1', 'TO-LATE', 'preparing', 'takeaway', { slotTime: '18:30' }), ticket('o2', 'TO-SOON', 'accepted', 'takeaway', { slotTime: '19:00' }), ticket('o3', 'TO-DONE', 'ready', 'takeaway', { slotTime: '18:15' })]),
      ),
    )
    try {
      await renderApp('/staff/kitchen')

      expect(await screen.findByRole('article', { name: 'TO-LATE' })).toHaveTextContent('Late 12 min')
      expect(screen.getByRole('article', { name: 'TO-SOON' })).not.toHaveTextContent('late')
      expect(screen.getByRole('article', { name: 'TO-DONE' })).not.toHaveTextContent('late')
      // The late ticket says so once, in its banner; the others say how their slot stands.
      expect(screen.getByRole('article', { name: 'TO-LATE' }).querySelector('[data-timing]')).toBeNull()
      expect(screen.getByRole('article', { name: 'TO-SOON' }).querySelector('[data-timing]')).toHaveTextContent('Due in 18 min')
      expect(screen.getByRole('article', { name: 'TO-DONE' }).querySelector('[data-timing]')).toHaveTextContent('Waiting 27 min')
    } finally {
      vi.useRealTimers()
    }
  })

  it('says what the slot means at every stage, never a bare "Due"', async () => {
    // 18:42 in Amsterdam on Tuesday 10 November 2026.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-10T17:42:00Z') })
    signInAs('Kitchen')
    const cases: [reference: string, status: string, method: string, slotTime: string, cue: string][] = [
      ['TO-NEW', 'placed', 'takeaway', '19:00', 'Due in 18 min'],
      ['TO-NOW', 'accepted', 'takeaway', '18:42', 'Due now'],
      ['TO-PICK', 'ready', 'takeaway', '18:50', 'Pickup in 8 min'],
      ['TO-RIDE', 'ready', 'delivery', '18:50', 'Delivery due in 8 min'],
      ['TO-WAIT', 'ready', 'takeaway', '18:40', 'Waiting 2 min'],
      ['TO-ROAD', 'out-for-delivery', 'delivery', '19:00', 'En route · due in 18 min'],
    ]
    server.use(http.get('/api/staff/kitchen/orders', () => HttpResponse.json(cases.map(([reference, status, method, slotTime]) => ticket(reference, reference, status, method, { slotTime })))))
    try {
      await renderApp('/staff/kitchen')
      await screen.findByRole('article', { name: 'TO-NEW' })

      for (const [reference, , , slotTime, cue] of cases) {
        const article = screen.getByRole('article', { name: reference })
        expect(article).toHaveTextContent(`Slot${slotTime}`)
        expect(article.querySelector('[data-timing]')).toHaveTextContent(cue)
        expect(within(article).queryByText('Due')).not.toBeInTheDocument()
      }
    } finally {
      vi.useRealTimers()
    }
  })

  it('raises the late alert on a delivery still on the road past its slot, as on one still being made', async () => {
    // 18:42 in Amsterdam on Tuesday 10 November 2026.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-10T17:42:00Z') })
    signInAs('Kitchen')
    server.use(
      http.get('/api/staff/kitchen/orders', () =>
        HttpResponse.json([
          ticket('o1', 'TO-COOK', 'preparing', 'takeaway', { slotTime: '18:30' }),
          ticket('o2', 'TO-PAST', 'out-for-delivery', 'delivery', { slotTime: '18:35' }),
          ticket('o3', 'TO-ROAD', 'out-for-delivery', 'delivery', { slotTime: '19:00' }),
          ticket('o4', 'TO-PASS', 'ready', 'delivery', { slotTime: '18:35' }),
        ]),
      ),
    )
    try {
      await renderApp('/staff/kitchen')

      const cooking = await screen.findByRole('article', { name: 'TO-COOK' })
      const past = screen.getByRole('article', { name: 'TO-PAST' })
      // The same banner and the same error frame as a late ticket in Preparing.
      expect(past.querySelector('[data-late]')).toHaveTextContent('Late 7 min · En route')
      expect(past.className).toBe(cooking.className)
      expect(past).toHaveClass('border-error', 'border-l-4')
      // Lateness is said once, in the banner: no second line beneath the slot, and no quiet hourglass.
      expect(past.querySelector('[data-timing]')).toBeNull()
      expect(past).not.toHaveTextContent('min past')

      // On the road and still in time: no alert. Ready on the pass and past its slot: waiting on the rider, not late.
      const road = screen.getByRole('article', { name: 'TO-ROAD' })
      expect(road.querySelector('[data-late]')).toBeNull()
      expect(road).toHaveClass('border-rule')
      expect(road.querySelector('[data-timing]')).toHaveTextContent('En route · due in 18 min')
      const pass = screen.getByRole('article', { name: 'TO-PASS' })
      expect(pass.querySelector('[data-late]')).toBeNull()
      expect(pass.querySelector('[data-timing]')).toHaveTextContent('Waiting 7 min')
    } finally {
      vi.useRealTimers()
    }
  })

  it('has no detectable accessibility violations', async () => {
    signInAs('Kitchen')
    server.use(http.get('/api/staff/kitchen/orders', () => HttpResponse.json([ticket('o1', 'TO-AAAA', 'ready')])))
    const { container } = await renderApp('/staff/kitchen')
    await screen.findByRole('article', { name: 'TO-AAAA' })

    await expectNoAxeViolations(container)
  })
})
