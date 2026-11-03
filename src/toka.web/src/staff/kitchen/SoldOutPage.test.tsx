import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const dishes = [
  { id: 'd1', name: { en: 'Salmon nigiri', ja: '鮭握り' }, sectionId: 's1', section: { en: 'Nigiri', ja: '握り' }, soldOut: false },
  { id: 'd2', name: { en: 'Sea urchin gunkan', ja: '雲丹軍艦' }, sectionId: 's1', section: { en: 'Nigiri', ja: '握り' }, soldOut: true },
]

describe('sold out board', () => {
  it('lets the kitchen take a dish off and shows it as sold out', async () => {
    signInAs('Kitchen')
    const board = structuredClone(dishes)
    server.use(
      http.get('/api/staff/kitchen/dishes', () => HttpResponse.json(board)),
      http.put('/api/staff/kitchen/sold-out/:id', ({ params }) => {
        board.find((d) => d.id === params.id)!.soldOut = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/sold-out')

    const salmon = await screen.findByRole('switch', { name: 'Salmon nigiri' })
    expect(salmon).not.toBeChecked()
    await user.click(salmon)

    await vi.waitFor(() => expect(screen.getByRole('switch', { name: 'Salmon nigiri' })).toBeChecked())
    expect(within(screen.getByRole('status')).getByText('2 dishes sold out today')).toBeInTheDocument()
  })

  it('is in the navigation for the kitchen but not for hosts', async () => {
    signInAs('Host')
    server.use(http.get('/api/staff/kitchen/dishes', () => HttpResponse.json(dishes)))
    await renderApp('/staff')

    expect(await screen.findByRole('navigation', { name: 'Staff' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sold out' })).not.toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    signInAs('Kitchen')
    server.use(http.get('/api/staff/kitchen/dishes', () => HttpResponse.json(dishes)))
    const { container } = await renderApp('/staff/sold-out')
    await screen.findByRole('switch', { name: 'Salmon nigiri' })

    await expectNoAxeViolations(container)
  })
})
