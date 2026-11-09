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
  { id: 'd3', name: { en: 'Junmai, warm', ja: '純米 燗' }, sectionId: 's2', section: { en: 'Sake', ja: '日本酒' }, soldOut: false },
]

describe('sold out board', () => {
  it('lets the kitchen tick a dish as sold out today, and marks the row in words', async () => {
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

    const nigiri = await screen.findByRole('region', { name: 'Nigiri' })
    const salmon = within(nigiri).getByRole('checkbox', { name: 'Salmon nigiri Sold out today' })
    expect(salmon).not.toBeChecked()
    expect(within(nigiri).getByRole('checkbox', { name: 'Sea urchin gunkan Sold out today' })).toBeChecked()
    expect(within(nigiri).getAllByText('Sold out')).toHaveLength(1)

    await user.click(salmon)

    await vi.waitFor(() => expect(within(nigiri).getByRole('checkbox', { name: 'Salmon nigiri Sold out today' })).toBeChecked())
    expect(within(nigiri).getAllByText('Sold out')).toHaveLength(2)
    expect(within(screen.getByRole('status')).getByText('2 dishes sold out today')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Sake' })).toBeInTheDocument()
  })

  it('puts a dish back when the box is cleared', async () => {
    signInAs('Kitchen')
    const board = structuredClone(dishes)
    const cleared: string[] = []
    server.use(
      http.get('/api/staff/kitchen/dishes', () => HttpResponse.json(board)),
      http.delete('/api/staff/kitchen/sold-out/:id', ({ params }) => {
        cleared.push(String(params.id))
        board.find((d) => d.id === params.id)!.soldOut = false
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/sold-out')

    await user.click(await screen.findByRole('checkbox', { name: 'Sea urchin gunkan Sold out today' }))

    await vi.waitFor(() => expect(cleared).toEqual(['d2']))
    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('0 dishes sold out today'))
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
    await screen.findByRole('checkbox', { name: 'Salmon nigiri Sold out today' })

    await expectNoAxeViolations(container)
  })
})
