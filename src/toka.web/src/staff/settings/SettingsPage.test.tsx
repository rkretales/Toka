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

  it('checks a VAT rate before sending, says a saved rate, and keeps focus on Save', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/settings')
    const vat = await screen.findByRole('table', { name: 'VAT categories' })
    const food = within(vat).getByLabelText('Food rate (%)')

    await user.clear(food)
    await user.click(within(vat).getByRole('button', { name: 'Save Food' }))
    expect(food).toHaveAttribute('aria-invalid', 'true')
    expect(food).toHaveAccessibleDescription('Enter a rate from 0 to 100.')
    expect(food).toHaveFocus()
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(0)

    await user.type(food, '10')
    expect(food).not.toHaveAttribute('aria-invalid')
    const save = within(vat).getByRole('button', { name: 'Save Food' })
    await user.click(save)
    expect(await screen.findByText('Food VAT is now 10%.')).toBeInTheDocument()
    expect(save).toHaveFocus()
  })

  it('names a VAT rate that was not saved, and why', async () => {
    server.use(http.put('/api/staff/settings/vat-categories/:code', () => HttpResponse.json({ title: 'Service Unavailable', status: 503 }, { status: 503 })))
    const user = userEvent.setup()
    await renderApp('/staff/settings')
    const vat = await screen.findByRole('table', { name: 'VAT categories' })

    await user.click(within(vat).getByRole('button', { name: 'Save Alcohol' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Alcohol VAT: \S/)
    expect(within(vat).getByRole('button', { name: 'Save Alcohol' })).toHaveFocus()
  })

  it('checks the restaurant details before sending, and says when they are saved', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/settings')
    const details = await screen.findByRole('form', { name: 'Restaurant' })

    await user.clear(within(details).getByLabelText('Name'))
    await user.click(within(details).getByRole('button', { name: 'Save restaurant details' }))
    expect(within(details).getByLabelText('Name')).toHaveFocus()
    expect(within(details).getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true')
    expect(calls).toHaveLength(0)

    await user.type(within(details).getByLabelText('Name'), 'Tōka')
    const save = within(details).getByRole('button', { name: 'Save restaurant details' })
    await user.click(save)
    expect(await screen.findByText('Restaurant details saved.')).toBeInTheDocument()
    expect(save).toHaveFocus()
  })

  it('names a closure that could not be removed, and moves focus on once one is', async () => {
    server.use(
      http.get('/api/staff/closures', () =>
        HttpResponse.json([
          { id: 'c1', date: '2026-09-17', service: 'Lunch', reason: 'Staff training' },
          { id: 'c3', date: '2026-12-24', service: null, reason: '' },
        ]),
      ),
      http.delete('/api/staff/closures/c1', () => HttpResponse.json({ title: 'Service Unavailable', status: 503 }, { status: 503 })),
    )
    const user = userEvent.setup()
    await renderApp('/staff/settings')
    const closures = await screen.findByRole('table', { name: 'Closures' })

    // Three-letter months, as everywhere else.
    await user.click(await within(closures).findByRole('button', { name: 'Remove the closure on 17 Sep 2026' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Remove the closure on 17 Sep 2026: \S/)

    await user.click(within(closures).getByRole('button', { name: 'Remove the closure on 24 Dec 2026' }))
    expect(await screen.findByText('Closure on 24 Dec 2026 removed.')).toBeInTheDocument()
    await vi.waitFor(() => expect(within(closures).getByRole('button', { name: 'Remove the closure on 17 Sep 2026' })).toHaveFocus())
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = await renderApp('/staff/settings')
    await screen.findByRole('form', { name: 'Restaurant' })

    await expectNoAxeViolations(container)
  })
})
