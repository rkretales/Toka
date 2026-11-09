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
    const first = within(incoming).getByRole('article', { name: 'TO-AAAA' })
    expect(first).toHaveTextContent('2 × Salmon and roe bento')
    expect(first).toHaveTextContent('Check ID: alcohol')
    expect(first).toHaveTextContent('Lantern Lane 3, 1002')
    expect(within(screen.getByRole('region', { name: /Preparing/ })).getByRole('article', { name: 'TO-BBBB' })).toBeInTheDocument()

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

      expect(await screen.findByRole('article', { name: 'TO-LATE' })).toHaveTextContent('12 min late')
      expect(screen.getByRole('article', { name: 'TO-SOON' })).not.toHaveTextContent('late')
      expect(screen.getByRole('article', { name: 'TO-DONE' })).not.toHaveTextContent('late')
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
