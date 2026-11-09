import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'
import { pinToday } from '../../test/clock'

const settings = {
  name: 'Tōka',
  currency: 'EUR',
  timeZone: 'Europe/Amsterdam',
  foodTargetPercent: 30,
  drinkTargetPercent: 25,
  vatCategories: [
    { code: 'food', name: 'Food', ratePercent: 9 },
    { code: 'alcohol', name: 'Alcohol', ratePercent: 21 },
  ],
}

describe('settings', () => {
  let calls: { method: string; path: string; body: unknown }[]
  beforeEach(() => {
    calls = []
    signInAs('Manager')
    const record = async ({ request }: { request: Request }) => {
      calls.push({ method: request.method, path: new URL(request.url).pathname, body: request.method === 'DELETE' ? null : await request.json() })
      return request.method === 'POST' ? HttpResponse.json({ id: 'c2', date: '2026-12-25', service: null, reason: 'Christmas' }, { status: 201 }) : new HttpResponse(null, { status: 204 })
    }
    server.use(
      http.get('/api/staff/settings', () => HttpResponse.json(settings)),
      http.get('/api/staff/closures', () => HttpResponse.json([{ id: 'c1', date: '2026-11-17', service: 'Lunch', reason: 'Staff training' }])),
      http.put('/api/staff/settings', record),
      http.put('/api/staff/settings/vat-categories/:code', record),
      http.post('/api/staff/closures', record),
      http.delete('/api/staff/closures/:id', record),
    )
  })

  it('changes the restaurant details and a VAT rate', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/settings')

    const details = await screen.findByRole('form', { name: 'Restaurant' })
    const target = within(details).getByLabelText('Food cost target (%)')
    await user.clear(target)
    await user.type(target, '28')
    await user.click(within(details).getByRole('button', { name: 'Save restaurant details' }))
    await vi.waitFor(() => expect(calls).toContainEqual({ method: 'PUT', path: '/api/staff/settings', body: { name: 'Tōka', timeZone: 'Europe/Amsterdam', foodTargetPercent: 28, drinkTargetPercent: 25 } }))

    const vat = screen.getByRole('table', { name: 'VAT categories' })
    const alcohol = within(vat).getByLabelText('Alcohol rate (%)')
    expect(within(within(vat).getByRole('row', { name: /Alcohol/ })).getByText('%')).toBeInTheDocument()
    await user.clear(alcohol)
    await user.type(alcohol, '21.5')
    await user.click(within(vat).getByRole('button', { name: 'Save Alcohol' }))
    await vi.waitFor(() => expect(calls).toContainEqual({ method: 'PUT', path: '/api/staff/settings/vat-categories/alcohol', body: { name: 'Alcohol', ratePercent: 21.5 } }))
  })

  it('adds and removes closures', async () => {
    pinToday()
    const user = userEvent.setup()
    await renderApp('/staff/settings')

    const closures = await screen.findByRole('table', { name: 'Closures' })
    expect(await within(closures).findByRole('row', { name: /17 Nov 2026 Lunch Staff training/ })).toBeInTheDocument()

    const form = screen.getByRole('form', { name: 'Add a closure' })
    await user.click(within(form).getByLabelText('Date'))
    await user.click(within(form).getByRole('button', { name: 'Next month' }))
    await user.click(within(form).getByRole('button', { name: 'Friday 25 December 2026' }))
    await user.type(within(form).getByLabelText('Reason'), 'Christmas')
    await user.click(within(form).getByRole('button', { name: 'Add closure' }))
    await vi.waitFor(() => expect(calls).toContainEqual({ method: 'POST', path: '/api/staff/closures', body: { date: '2026-12-25', service: null, reason: 'Christmas' } }))

    await user.click(within(closures).getByRole('button', { name: 'Remove the closure on 17 Nov 2026' }))
    await vi.waitFor(() => expect(calls).toContainEqual({ method: 'DELETE', path: '/api/staff/closures/c1', body: null }))
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = await renderApp('/staff/settings')
    await screen.findByRole('form', { name: 'Restaurant' })

    await expectNoAxeViolations(container)
  })
})
