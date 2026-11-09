import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const eur = (amount: number) => ({ amount, currency: 'EUR' })
const sections = [
  { id: 's1', name: { en: 'Sashimi', ja: 'お造り' }, kind: 'food', sortOrder: 0 },
  { id: 's2', name: { en: 'Sake', ja: '日本酒' }, kind: 'drink', sortOrder: 0 },
  { id: 's3', name: { en: 'Sweets', ja: '甘味' }, kind: 'food', sortOrder: 0 },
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

const bream = dish('d1', 'Sea bream, kelp-cured', '鯛の昆布締め', 's1', 24, ['fish', 'soybeans'])
const sorbet = dish('d3', 'Yuzu sorbet', '柚子シャーベット', 's3', 8)

const shortKaiseki = {
  id: 'm1',
  name: { en: 'Short kaiseki', ja: '小懐石' },
  description: { en: 'Five courses.', ja: '五品。' },
  kind: 'kaiseki',
  grossPricePerGuest: eur(95),
  netPricePerGuest: eur(87.16),
  allergens: ['fish', 'soybeans'],
  courses: [
    { position: 1, courseName: { en: 'Sashimi', ja: '向付' }, dish: bream },
    { position: 2, courseName: null, dish: sorbet },
  ],
}

const problem = (errors: Record<string, string[]>) =>
  HttpResponse.json({ status: 400, title: 'The request is not valid.', code: 'validation.failed', errors }, { status: 400, headers: { 'Content-Type': 'application/problem+json' } })

describe('staff menu editor', () => {
  let dishes: ReturnType<typeof dish>[]
  let posted: unknown
  let setMenuPosted: unknown
  let setMenuPut: unknown

  beforeEach(() => {
    signInAs('Manager')
    dishes = [bream, sorbet]
    posted = undefined
    setMenuPosted = undefined
    setMenuPut = undefined
    server.use(
      http.get('/api/staff/menu/sections', () => HttpResponse.json(sections)),
      http.get('/api/staff/settings', () => HttpResponse.json(settings)),
      http.get('/api/staff/menu/dishes', () => HttpResponse.json(dishes)),
      http.get('/api/staff/menu/set-menus', () => HttpResponse.json([shortKaiseki])),
      http.post('/api/staff/menu/dishes', async ({ request }) => {
        posted = await request.json()
        const created = dish('d2', 'Hokkaido scallop', '北海道産帆立', 's1', 22, ['molluscs'])
        dishes.push(created)
        return HttpResponse.json(created, { status: 201 })
      }),
      http.post('/api/staff/menu/set-menus', async ({ request }) => {
        setMenuPosted = await request.json()
        return HttpResponse.json({ ...shortKaiseki, id: 'm2' }, { status: 201 })
      }),
      http.put('/api/staff/menu/set-menus/m1', async ({ request }) => {
        setMenuPut = await request.json()
        return HttpResponse.json(shortKaiseki)
      }),
    )
  })

  it('lists dishes in one table, grouped under their menu sections, with gross and net prices', async () => {
    await renderApp('/staff/menu')

    const menu = await screen.findByRole('table', { name: 'Dishes' })
    const sashimi = within(menu).getByRole('rowgroup', { name: 'Sashimi' })
    const row = within(sashimi).getByRole('row', { name: /Sea bream, kelp-cured/ })
    expect(within(row).getByText('€24.00')).toBeInTheDocument()
    expect(within(row).getByText('€22.02')).toBeInTheDocument()
    expect(within(row).getByText('Dine-in')).toBeInTheDocument()
    expect(within(within(menu).getByRole('rowgroup', { name: 'Sake' })).getByText('No dishes yet.')).toBeInTheDocument()
  })

  it('names allergens the way the guest menu does, not by their codes', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/menu')

    const row = within(await screen.findByRole('table', { name: 'Dishes' })).getByRole('row', { name: /Sea bream, kelp-cured/ })
    expect(within(row).getByText('Fish, Soy')).toBeInTheDocument()

    await user.click(within(row).getByRole('button', { name: 'Edit Sea bream, kelp-cured' }))
    const form = screen.getByRole('form', { name: 'Edit Sea bream, kelp-cured' })
    expect(within(form).getByRole('checkbox', { name: 'Soy' })).toBeChecked()
    expect(within(form).getByRole('checkbox', { name: 'Tree nuts' })).not.toBeChecked()
    expect(within(form).queryByRole('checkbox', { name: 'soybeans' })).not.toBeInTheDocument()
  })

  it('opens the editor beside the table only when asked, and closes it with Escape', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/menu')
    await screen.findByRole('table', { name: 'Dishes' })
    expect(screen.queryByRole('complementary', { name: 'Dish editor' })).not.toBeInTheDocument()

    const edit = screen.getByRole('button', { name: 'Edit Sea bream, kelp-cured' })
    await user.click(edit)
    const editor = screen.getByRole('complementary', { name: 'Dish editor' })
    expect(within(editor).getByRole('form', { name: 'Edit Sea bream, kelp-cured' })).toBeInTheDocument()
    expect(editor).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('complementary', { name: 'Dish editor' })).not.toBeInTheDocument()
    expect(edit).toHaveFocus()
  })

  it('adds a dish from the form', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/menu')
    await screen.findByRole('table', { name: 'Dishes' })

    await user.click(screen.getByRole('button', { name: 'Add dish' }))
    const form = screen.getByRole('form', { name: 'New dish' })
    await user.selectOptions(within(form).getByLabelText('Menu section'), 's1')
    await user.type(within(form).getByLabelText('Name (English)'), 'Hokkaido scallop')
    await user.type(within(form).getByLabelText('Name (Japanese)'), '北海道産帆立')
    await user.type(within(form).getByLabelText('Price incl. VAT'), '22')
    await user.click(within(form).getByRole('checkbox', { name: 'Molluscs' }))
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

  it('checks a new dish before sending it, naming each missing field and going to the first', async () => {
    let posts = 0
    server.use(
      http.post('/api/staff/menu/dishes', () => {
        posts++
        return new HttpResponse(null, { status: 500 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/menu')
    await screen.findByRole('table', { name: 'Dishes' })

    await user.click(screen.getByRole('button', { name: 'Add dish' }))
    const form = screen.getByRole('form', { name: 'New dish' })
    await user.click(within(form).getByRole('button', { name: 'Save dish' }))

    expect(await within(form).findByText('Enter the English name.')).toBeInTheDocument()
    expect(within(form).getByLabelText('Name (Japanese)')).toHaveAccessibleDescription('Enter the Japanese name.')
    expect(within(form).getByLabelText('Price incl. VAT')).toHaveAccessibleDescription('Enter a price above €0.')
    await vi.waitFor(() => expect(within(form).getByLabelText('Name (English)')).toHaveFocus())
    expect(posts).toBe(0)
  })

  it('shows the server validation message next to the field it is about', async () => {
    server.use(http.post('/api/staff/menu/dishes', () => problem({ 'name.ja': ['The Ja field is required.'] })))
    const user = userEvent.setup()
    await renderApp('/staff/menu')
    await screen.findByRole('table', { name: 'Dishes' })

    await user.click(screen.getByRole('button', { name: 'Add dish' }))
    const form = screen.getByRole('form', { name: 'New dish' })
    await user.type(within(form).getByLabelText('Name (English)'), 'Scallop')
    await user.type(within(form).getByLabelText('Name (Japanese)'), 'ほたて')
    await user.type(within(form).getByLabelText('Price incl. VAT'), '22')
    await user.click(within(form).getByRole('button', { name: 'Save dish' }))

    // In the field's own words, not the framework's, with focus on the field and a line above the button.
    expect(await within(form).findByText('Enter the name (Japanese).')).toBeInTheDocument()
    expect(within(form).getByLabelText('Name (Japanese)')).toHaveAttribute('aria-invalid', 'true')
    expect(within(form).getByLabelText('Name (Japanese)')).toHaveFocus()
    expect(within(form).getByRole('alert')).toHaveTextContent('Check the highlighted fields.')
  })

  it('lists set menus with their price per guest, number of courses and VAT category', async () => {
    await renderApp('/staff/menu')

    const setMenus = await screen.findByRole('table', { name: 'Set menus' })
    const row = within(setMenus).getByRole('row', { name: /Short kaiseki/ })
    expect(within(row).getByText('Kaiseki')).toBeInTheDocument()
    expect(within(row).getByText('€95.00')).toBeInTheDocument()
    expect(within(row).getByText('€87.16')).toBeInTheDocument()
    expect(within(row).getByRole('cell', { name: '2' })).toBeInTheDocument()
    expect(within(row).getByText('Food')).toBeInTheDocument()
  })

  it('edits a set menu course by course in the side panel', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/menu')

    await user.click(await screen.findByRole('button', { name: 'Edit Short kaiseki' }))
    const editor = screen.getByRole('complementary', { name: 'Set menu editor' })
    const form = within(editor).getByRole('form', { name: 'Edit Short kaiseki' })
    expect(within(form).getByLabelText('Name (English)')).toHaveValue('Short kaiseki')
    expect(within(form).getByLabelText('Kind')).toHaveValue('kaiseki')
    expect(within(form).getByLabelText('Price per guest incl. VAT')).toHaveValue('95')
    expect(within(form).getByText('Food (9%)')).toBeInTheDocument()

    const course = (n: number) => within(form).getByRole('group', { name: `Course ${n}` })
    expect(within(course(1)).getByLabelText('Dish')).toHaveValue('d1')
    // Each course keeps to one line: its name folds away behind a toggle that reads it out.
    const naming = within(course(1)).getByRole('button', { name: 'Course name: Sashimi · 向付' })
    expect(naming).toHaveAttribute('aria-expanded', 'false')
    expect(within(course(1)).queryByLabelText('Course name (English)')).not.toBeInTheDocument()
    await user.click(naming)
    expect(naming).toHaveAttribute('aria-expanded', 'true')
    expect(within(course(1)).getByLabelText('Course name (English)')).toHaveValue('Sashimi')

    // The sorbet moves to the front, a third course is added, then the sorbet's course is removed.
    await user.click(within(course(2)).getByRole('button', { name: 'Move course 2 up' }))
    expect(within(course(1)).getByLabelText('Dish')).toHaveValue('d3')
    expect(within(course(1)).getByRole('button', { name: 'Move course 1 up' })).toHaveAttribute('aria-disabled', 'true')

    await user.click(within(form).getByRole('button', { name: 'Add course' }))
    await user.selectOptions(within(course(3)).getByLabelText('Dish'), 'd3')
    await user.click(within(course(3)).getByRole('button', { name: 'Add a course name' }))
    await user.type(within(course(3)).getByLabelText('Course name (English)'), 'Sweet')
    await user.type(within(course(3)).getByLabelText('Course name (Japanese)'), '水菓子')
    await user.click(within(course(1)).getByRole('button', { name: 'Remove course 1' }))
    expect(within(form).getAllByRole('group', { name: /^Course \d$/ })).toHaveLength(2)

    const price = within(form).getByLabelText('Price per guest incl. VAT')
    await user.clear(price)
    await user.type(price, '98')
    await user.click(within(form).getByRole('button', { name: 'Save set menu' }))

    await vi.waitFor(() =>
      expect(setMenuPut).toEqual({
        name: { en: 'Short kaiseki', ja: '小懐石' },
        description: { en: 'Five courses.', ja: '五品。' },
        kind: 'kaiseki',
        grossPricePerGuest: 98,
        vatCategory: 'food',
        courses: [
          { dishId: 'd1', courseName: { en: 'Sashimi', ja: '向付' } },
          { dishId: 'd3', courseName: { en: 'Sweet', ja: '水菓子' } },
        ],
      }),
    )
    await vi.waitFor(() => expect(screen.queryByRole('complementary', { name: 'Set menu editor' })).not.toBeInTheDocument())
  })

  it('adds a set menu, checking every course has a dish and a whole course name first', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/menu')
    await screen.findByRole('table', { name: 'Set menus' })

    await user.click(screen.getByRole('button', { name: 'Add set menu' }))
    const form = screen.getByRole('form', { name: 'New set menu' })
    await user.type(within(form).getByLabelText('Name (English)'), 'Omakase')
    await user.type(within(form).getByLabelText('Name (Japanese)'), 'おまかせ')
    await user.selectOptions(within(form).getByLabelText('Kind'), 'omakase')
    await user.type(within(form).getByLabelText('Price per guest incl. VAT'), '165')

    const first = within(form).getByRole('group', { name: 'Course 1' })
    await user.click(within(first).getByRole('button', { name: 'Add a course name' }))
    await user.type(within(first).getByLabelText('Course name (English)'), 'Sashimi')
    await user.click(within(form).getByRole('button', { name: 'Save set menu' }))
    expect(within(first).getByText('Choose the dish for this course.')).toBeInTheDocument()
    expect(within(first).getByLabelText('Dish')).toHaveAttribute('aria-invalid', 'true')
    expect(within(first).getByText('Give the course name in English and Japanese, or neither.')).toBeInTheDocument()
    expect(setMenuPosted).toBeUndefined()

    await user.selectOptions(within(first).getByLabelText('Dish'), 'd1')
    await user.clear(within(first).getByLabelText('Course name (English)'))
    await user.click(within(form).getByRole('button', { name: 'Save set menu' }))

    await vi.waitFor(() =>
      expect(setMenuPosted).toEqual({
        name: { en: 'Omakase', ja: 'おまかせ' },
        description: { en: '', ja: '' },
        kind: 'omakase',
        grossPricePerGuest: 165,
        vatCategory: 'food',
        courses: [{ dishId: 'd1', courseName: null }],
      }),
    )
  })

  it('shows the server validation message for set menu courses', async () => {
    server.use(http.post('/api/staff/menu/set-menus', () => problem({ courses: ['Every course must be served by a dish that is on the menu.'] })))
    const user = userEvent.setup()
    await renderApp('/staff/menu')
    await screen.findByRole('table', { name: 'Set menus' })

    await user.click(screen.getByRole('button', { name: 'Add set menu' }))
    const form = screen.getByRole('form', { name: 'New set menu' })
    await user.type(within(form).getByLabelText('Name (English)'), 'Omakase')
    await user.type(within(form).getByLabelText('Name (Japanese)'), 'おまかせ')
    await user.type(within(form).getByLabelText('Price per guest incl. VAT'), '165')
    await user.selectOptions(within(within(form).getByRole('group', { name: 'Course 1' })).getByLabelText('Dish'), 'd1')
    await user.click(within(form).getByRole('button', { name: 'Save set menu' }))

    expect(await within(form).findByText('Every course must be served by a dish that is on the menu.')).toBeInTheDocument()
  })

  it('has no detectable accessibility violations with the form open', async () => {
    const user = userEvent.setup()
    const { container } = await renderApp('/staff/menu')
    await screen.findByRole('table', { name: 'Dishes' })
    await user.click(screen.getByRole('button', { name: 'Add dish' }))

    await expectNoAxeViolations(container)
  })

  it('has no detectable accessibility violations with a set menu open', async () => {
    const user = userEvent.setup()
    const { container } = await renderApp('/staff/menu')
    await user.click(await screen.findByRole('button', { name: 'Edit Short kaiseki' }))

    await expectNoAxeViolations(container)
  })
})
