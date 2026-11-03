import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const eur = (amount: number) => ({ amount, currency: 'EUR' })
const sections = [
  { id: 's1', name: { en: 'Sashimi', ja: 'お造り' }, kind: 'food', sortOrder: 0 },
  { id: 's2', name: { en: 'Sake', ja: '日本酒' }, kind: 'drink', sortOrder: 0 },
]
const settings = {
  name: 'Tōka',
  currency: 'EUR',
  timeZone: 'Europe/Amsterdam',
  vatCategories: [
    { code: 'alcohol', name: 'Alcohol', ratePercent: 21 },
    { code: 'food', name: 'Food', ratePercent: 9 },
  ],
}

function dish(id: string, en: string, ja: string, sectionId: string, price: number, allergens: string[] = []) {
  return {
    id,
    sectionId,
    name: { en, ja },
    description: { en: '', ja: '' },
    grossPrice: eur(price),
    netPrice: eur(Math.round((price / 1.09) * 100) / 100),
    vatCategory: 'food',
    allergens,
    channels: ['dine-in'],
    sortOrder: 0,
    isArchived: false,
  }
}

describe('staff menu editor', () => {
  let dishes: ReturnType<typeof dish>[]
  let posted: unknown

  beforeEach(() => {
    signInAs('Manager')
    dishes = [dish('d1', 'Sea bream, kelp-cured', '鯛の昆布締め', 's1', 24, ['fish', 'soybeans'])]
    posted = undefined
    server.use(
      http.get('/api/staff/menu/sections', () => HttpResponse.json(sections)),
      http.get('/api/staff/settings', () => HttpResponse.json(settings)),
      http.get('/api/staff/menu/dishes', () => HttpResponse.json(dishes)),
      http.post('/api/staff/menu/dishes', async ({ request }) => {
        posted = await request.json()
        const created = dish('d2', 'Hokkaido scallop', '北海道産帆立', 's1', 22, ['molluscs'])
        dishes.push(created)
        return HttpResponse.json(created, { status: 201 })
      }),
    )
  })

  it('lists dishes under their menu sections with gross and net prices', async () => {
    await renderApp('/staff/menu')

    const sashimi = await screen.findByRole('table', { name: 'Sashimi' })
    const row = within(sashimi).getByRole('row', { name: /Sea bream, kelp-cured/ })
    expect(within(row).getByText('€24.00')).toBeInTheDocument()
    expect(within(row).getByText('€22.02')).toBeInTheDocument()
    expect(within(row).getByText('fish, soybeans')).toBeInTheDocument()
  })

  it('adds a dish from the form', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/menu')
    await screen.findByRole('table', { name: 'Sashimi' })

    await user.click(screen.getByRole('button', { name: 'Add dish' }))
    const form = screen.getByRole('form', { name: 'New dish' })
    await user.selectOptions(within(form).getByLabelText('Menu section'), 's1')
    await user.type(within(form).getByLabelText('Name (English)'), 'Hokkaido scallop')
    await user.type(within(form).getByLabelText('Name (Japanese)'), '北海道産帆立')
    await user.type(within(form).getByLabelText('Price incl. VAT'), '22')
    await user.click(within(form).getByRole('checkbox', { name: 'molluscs' }))
    await user.click(within(form).getByRole('button', { name: 'Save dish' }))

    expect(await screen.findByRole('row', { name: /Hokkaido scallop/ })).toBeInTheDocument()
    expect(posted).toMatchObject({
      sectionId: 's1',
      name: { en: 'Hokkaido scallop', ja: '北海道産帆立' },
      grossPrice: 22,
      vatCategory: 'food',
      allergens: ['molluscs'],
      channels: ['dine-in', 'online'],
    })
  })

  it('shows the server validation message next to the field it is about', async () => {
    server.use(
      http.post('/api/staff/menu/dishes', () =>
        HttpResponse.json(
          { status: 400, title: 'The request is not valid.', code: 'validation.failed', errors: { 'name.ja': ['The Ja field is required.'] } },
          { status: 400, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    const user = userEvent.setup()
    await renderApp('/staff/menu')
    await screen.findByRole('table', { name: 'Sashimi' })

    await user.click(screen.getByRole('button', { name: 'Add dish' }))
    const form = screen.getByRole('form', { name: 'New dish' })
    await user.type(within(form).getByLabelText('Name (English)'), 'Scallop')
    await user.type(within(form).getByLabelText('Price incl. VAT'), '22')
    await user.click(within(form).getByRole('button', { name: 'Save dish' }))

    expect(await within(form).findByText('The Ja field is required.')).toBeInTheDocument()
    expect(within(form).getByLabelText('Name (Japanese)')).toHaveAttribute('aria-invalid', 'true')
  })

  it('has no detectable accessibility violations with the form open', async () => {
    const user = userEvent.setup()
    const { container } = await renderApp('/staff/menu')
    await screen.findByRole('table', { name: 'Sashimi' })
    await user.click(screen.getByRole('button', { name: 'Add dish' }))

    await expectNoAxeViolations(container)
  })
})
