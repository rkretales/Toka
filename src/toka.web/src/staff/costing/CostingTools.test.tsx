import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const name = (en: string) => ({ en, ja: '' })

describe('costing tools', () => {
  let putRecipe: unknown
  let postedCsv: string | undefined
  let postedIngredient: unknown

  beforeEach(() => {
    signInAs('Manager')
    putRecipe = undefined
    postedCsv = undefined
    postedIngredient = undefined
    server.use(
      http.get('/api/staff/settings', () => HttpResponse.json({ name: 'Tōka', currency: 'EUR', timeZone: 'Europe/Amsterdam', foodTargetPercent: 30, drinkTargetPercent: 25, vatCategories: [] })),
      http.get('/api/staff/costing/dish-costs', () =>
        HttpResponse.json({
          on: '2026-11-03',
          dishes: [{ dishId: 'd1', name: name('Bream sashimi'), kind: 'food', netPrice: 22.02, hasRecipe: true, cost: 6, costIsComplete: true, foodCostPercent: 27.2, targetFoodCostPercent: 30, overTarget: false }],
          setMenus: [{ setMenuId: 'm1', name: name('Autumn kaiseki'), netPrice: 114.68, cost: 31.2, costIsComplete: true, foodCostPercent: 27.2, targetFoodCostPercent: 30, overTarget: false }],
        }),
      ),
      http.get('/api/staff/costing/alerts', () => HttpResponse.json([])),
      http.get('/api/staff/costing/ingredients', () => HttpResponse.json([{ id: 'i1', name: 'Sea bream, whole', unit: 'kg', yieldPercent: 45, currentPrice: 18, currentPriceFrom: '2026-01-01' }])),
      http.get('/api/staff/costing/prep-recipes', () => HttpResponse.json([{ id: 'p1', name: 'Sushi rice', outputQuantity: 2, outputUnit: 'kg', lines: [] }])),
      http.get('/api/staff/costing/recipes/d1', () => HttpResponse.json({ dishId: 'd1', lines: [{ ingredientId: 'i1', prepRecipeId: null, quantity: 0.15 }] })),
      http.put('/api/staff/costing/recipes/d1', async ({ request }) => {
        putRecipe = await request.json()
        return new HttpResponse(null, { status: 204 })
      }),
      http.post('/api/staff/costing/price-list', async ({ request }) => {
        postedCsv = await request.text()
        return HttpResponse.json({ imported: 2, unknownIngredients: ['Wasabi root'], invalidLines: [{ line: 5, message: "'x' is not a price." }] })
      }),
      http.post('/api/staff/costing/ingredients', async ({ request }) => {
        postedIngredient = await request.json()
        return HttpResponse.json({ id: 'i2' }, { status: 201 })
      }),
    )
  })

  it('shows set menu costs next to dish costs', async () => {
    await renderApp('/staff/costing')

    const setMenus = await screen.findByRole('table', { name: 'Set menu costs' })
    expect(within(setMenus).getByRole('row', { name: /Autumn kaiseki/ })).toHaveTextContent('27.2%')
  })

  it('edits a dish recipe line by line', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/costing')

    await user.click(await screen.findByRole('button', { name: 'Recipe for Bream sashimi' }))
    const form = await screen.findByRole('form', { name: 'Recipe: Bream sashimi' })
    expect(await within(form).findByDisplayValue('0.15')).toBeInTheDocument()

    await user.click(within(form).getByRole('button', { name: 'Add line' }))
    const items = within(form).getAllByLabelText('Item')
    await user.selectOptions(items[1], 'prep:p1')
    await user.type(within(form).getAllByLabelText('Quantity')[1], '0.05')
    await user.click(within(form).getByRole('button', { name: 'Save recipe' }))

    await vi.waitFor(() =>
      expect(putRecipe).toEqual({
        lines: [
          { ingredientId: 'i1', prepRecipeId: null, quantity: 0.15 },
          { ingredientId: null, prepRecipeId: 'p1', quantity: 0.05 },
        ],
      }),
    )
  })

  it('shows the cost per portion and food cost as the recipe changes, before it is saved', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/costing')

    await user.click(await screen.findByRole('button', { name: 'Recipe for Bream sashimi' }))
    const form = await screen.findByRole('form', { name: 'Recipe: Bream sashimi' })
    // 0.15 kg of bream at €18/kg with a 45% yield is €6.00, over a net price of €22.02.
    expect(await within(form).findByText(/Cost per portion/)).toHaveTextContent('Cost per portion €6.00 · Food cost 27.2%')

    const quantity = within(form).getByLabelText('Quantity')
    await user.clear(quantity)
    await user.type(quantity, '0.3')
    expect(within(form).getByText(/Cost per portion/)).toHaveTextContent('Cost per portion €12.00 · Food cost 54.5%')
    expect(within(form).getByText('Over the 30% target')).toBeInTheDocument()

    // A prep recipe costs its lines over what it makes: Sushi rice has none yet, so it adds nothing.
    await user.click(within(form).getByRole('button', { name: 'Add line' }))
    await user.selectOptions(within(form).getAllByLabelText('Item')[1], 'prep:p1')
    await user.type(within(form).getAllByLabelText('Quantity')[1], '0.05')
    expect(within(form).getByText(/Cost per portion/)).toHaveTextContent('Cost per portion €12.00')
  })

  it('imports a supplier price list and reports what it could not use', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/costing')

    // A styled button stands in for the browser's file control; the chosen file is named beside it once there is one.
    await screen.findByLabelText('Import supplier price list (CSV)')
    expect(screen.queryByText('No file chosen')).not.toBeInTheDocument()
    const file = new File(['name,price_per_unit,effective_from\nSea bream,19,2026-11-01\n'], 'prices.csv', { type: 'text/csv' })
    await user.upload(screen.getByLabelText('Import supplier price list (CSV)'), file)
    expect(await screen.findByText('prices.csv')).toBeInTheDocument()

    // The import's own status line (the page also keeps one for saved notes).
    expect(await screen.findByText(/2 prices imported/)).toHaveAttribute('role', 'status')
    expect(screen.getByText(/2 prices imported/)).toHaveTextContent('2 prices imported. Not found: Wasabi root. Line 5: \'x\' is not a price.')
    expect(postedCsv).toContain('Sea bream,19,2026-11-01')
    expect(screen.getByText('prices.csv')).toBeInTheDocument()
  })

  it('adds an ingredient with its first price', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/costing')

    await user.click(await screen.findByRole('button', { name: 'Add ingredient' }))
    const form = screen.getByRole('form', { name: 'New ingredient' })
    await user.type(within(form).getByLabelText('Name'), 'Yuzu')
    await user.type(within(form).getByLabelText('Price per unit'), '28')
    await user.clear(within(form).getByLabelText('Yield %'))
    await user.type(within(form).getByLabelText('Yield %'), '50')
    await user.click(within(form).getByRole('button', { name: 'Save ingredient' }))

    await vi.waitFor(() => expect(postedIngredient).toEqual({ name: 'Yuzu', unit: 'kg', yieldPercent: 50, pricePerUnit: 28, effectiveFrom: '2026-11-03' }))
  })

  it('checks a new ingredient before sending it, and says when the save fails', async () => {
    server.use(http.post('/api/staff/costing/ingredients', () => HttpResponse.json({ title: 'Service Unavailable', status: 503 }, { status: 503 })))
    const user = userEvent.setup()
    await renderApp('/staff/costing')

    await user.click(await screen.findByRole('button', { name: 'Add ingredient' }))
    const form = screen.getByRole('form', { name: 'New ingredient' })
    await user.click(within(form).getByRole('button', { name: 'Save ingredient' }))
    expect(within(form).getByText('Enter its name.')).toBeInTheDocument()
    expect(within(form).getByText('Enter a price of €0 or more.')).toBeInTheDocument()
    expect(within(form).getByLabelText('Name')).toHaveFocus()

    await user.type(within(form).getByLabelText('Name'), 'Yuzu')
    await user.type(within(form).getByLabelText('Price per unit'), '28')
    await user.click(within(form).getByRole('button', { name: 'Save ingredient' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('That did not go through. Try again in a moment.')
  })

  it('checks a new price before checking its impact', async () => {
    let previewed = false
    server.use(
      http.post('/api/staff/costing/ingredients/i1/prices/preview', () => {
        previewed = true
        return HttpResponse.json({ affected: [] })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/costing')

    await user.click(await screen.findByRole('button', { name: 'New price for Sea bream, whole' }))
    const form = screen.getByRole('form', { name: 'New price for Sea bream, whole' })
    await user.click(within(form).getByRole('button', { name: 'Check impact' }))

    expect(within(form).getByText('Enter a price of €0 or more.')).toBeInTheDocument()
    expect(within(form).getByLabelText('Price per kg')).toHaveFocus()
    expect(previewed).toBe(false)

    // Checked, focus goes to what it found (the button was busy meanwhile).
    await user.type(within(form).getByLabelText('Price per kg'), '20')
    await user.click(within(form).getByRole('button', { name: 'Check impact' }))
    await vi.waitFor(() => expect(within(form).getByText('No recipe uses this ingredient.')).toHaveFocus())
  })
})
