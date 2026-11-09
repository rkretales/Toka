import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'
import { pinToday } from '../../test/clock'

const name = (en: string, ja = '') => ({ en, ja })

const report = {
  on: '2026-11-03',
  dishes: [
    { dishId: 'd1', name: name('Bream sashimi'), kind: 'food', netPrice: 22.02, hasRecipe: true, cost: 7.2, costIsComplete: true, foodCostPercent: 32.7, targetFoodCostPercent: 30, overTarget: true },
    { dishId: 'd2', name: name('Edamame'), kind: 'food', netPrice: 5.5, hasRecipe: false, cost: null, costIsComplete: false, foodCostPercent: null, targetFoodCostPercent: 30, overTarget: false },
  ],
  setMenus: [],
}

const alerts = [{ kind: 'dish', id: 'd1', name: name('Bream sashimi'), foodCostPercent: 32.7, targetFoodCostPercent: 30 }]

const ingredients = [{ id: 'i1', name: 'Sea bream, whole', unit: 'kg', yieldPercent: 45, currentPrice: 18, currentPriceFrom: '2026-01-01' }]

describe('costing screen', () => {
  let posted: unknown
  beforeEach(() => {
    signInAs('Manager')
    posted = undefined
    server.use(
      http.get('/api/staff/settings', () => HttpResponse.json({ name: 'Tōka', currency: 'EUR', timeZone: 'Europe/Amsterdam', foodTargetPercent: 30, drinkTargetPercent: 25, vatCategories: [] })),
      http.get('/api/staff/costing/dish-costs', () => HttpResponse.json(report)),
      http.get('/api/staff/costing/alerts', () => HttpResponse.json(alerts)),
      http.get('/api/staff/costing/ingredients', () => HttpResponse.json(ingredients)),
      http.post('/api/staff/costing/ingredients/i1/prices/preview', () =>
        HttpResponse.json({
          effectiveFrom: '2026-11-10',
          affected: [
            { kind: 'dish', id: 'd3', name: name('Kelp-cured bream'), foodCostPercentBefore: 27.2, foodCostPercentAfter: 32.7, targetFoodCostPercent: 30, crossesTarget: true },
          ],
        }),
      ),
      http.post('/api/staff/costing/ingredients/i1/prices', async ({ request }) => {
        posted = await request.json()
        return new HttpResponse(null, { status: 201 })
      }),
    )
  })

  it('leads with margin alerts and flags dishes over target in words, not only colour', async () => {
    await renderApp('/staff/costing')

    const alertList = await screen.findByRole('list', { name: 'Margin alerts' })
    expect(within(alertList).getByText('Bream sashimi')).toBeInTheDocument()
    expect(within(alertList).getByRole('listitem')).toHaveTextContent('32.7% · target 30% · +2.7 pts')

    const costs = screen.getByRole('table', { name: 'Dish costs' })
    const bream = within(costs).getByRole('row', { name: /Bream sashimi/ })
    expect(within(bream).getByText('Over target')).toBeInTheDocument()
    const edamame = within(costs).getByRole('row', { name: /Edamame/ })
    expect(within(edamame).getByText('No recipe')).toBeInTheDocument()
  })

  it('shows the impact of a new price before saving it', async () => {
    pinToday()
    const user = userEvent.setup()
    await renderApp('/staff/costing')

    await user.click(await screen.findByRole('button', { name: 'New price for Sea bream, whole' }))
    const form = screen.getByRole('form', { name: 'New price for Sea bream, whole' })
    await user.type(within(form).getByLabelText('Price per kg'), '21.60')
    await user.click(within(form).getByLabelText('From'))
    await user.click(within(form).getByRole('button', { name: 'Tuesday 10 November 2026' }))
    await user.click(within(form).getByRole('button', { name: 'Check impact' }))

    const impact = await within(form).findByRole('list', { name: 'Dishes affected' })
    expect(within(impact).getByText('Kelp-cured bream')).toBeInTheDocument()
    expect(within(impact).getByText('27.2% → 32.7%')).toBeInTheDocument()
    expect(within(impact).getByText('Goes over target')).toBeInTheDocument()
    expect(posted).toBeUndefined()

    await user.click(within(form).getByRole('button', { name: 'Save price' }))
    await vi.waitFor(() => expect(posted).toEqual({ pricePerUnit: 21.6, effectiveFrom: '2026-11-10' }))
  })

  it('narrows the cost table to the columns that matter beside an open panel, keeping the over-target flag', async () => {
    server.use(
      http.get('/api/staff/costing/prep-recipes', () => HttpResponse.json([])),
      http.get('/api/staff/costing/recipes/d1', () => HttpResponse.json({ dishId: 'd1', lines: [] })),
    )
    const user = userEvent.setup()
    await renderApp('/staff/costing')

    const costs = await screen.findByRole('table', { name: 'Dish costs' })
    expect(within(costs).getByRole('columnheader', { name: 'Target' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Recipe for Bream sashimi' }))
    await screen.findByRole('form', { name: 'Recipe: Bream sashimi' })

    const narrowed = screen.getByRole('table', { name: 'Dish costs' })
    expect(within(narrowed).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Name', 'Net price', 'Cost', 'Food cost', 'Actions'])
    // What the Status column said still shows, beside the food cost.
    expect(within(within(narrowed).getByRole('row', { name: /Bream sashimi/ })).getByText('Over target')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(within(screen.getByRole('table', { name: 'Dish costs' })).getByRole('columnheader', { name: 'Status' })).toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = await renderApp('/staff/costing')
    await screen.findByRole('list', { name: 'Margin alerts' })

    await expectNoAxeViolations(container)
  })
})
