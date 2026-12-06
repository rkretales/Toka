import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import i18n from '../../app/i18n'
import { expectNoAxeViolations } from '../../test/axe'
import { dineInMenu } from '../../test/fixtures/menu'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'

describe('guest menu page', () => {
  beforeEach(() => server.use(http.get('/api/menu', ({ request }) => {
    expect(new URL(request.url).searchParams.get('channel')).toBe('dine-in')
    return HttpResponse.json(dineInMenu)
  })))
  afterEach(() => i18n.changeLanguage('en'))

  it('lists set menus with their courses, then à la carte dishes with prices and allergens', async () => {
    await renderApp('/menu')

    const kaiseki = await screen.findByRole('region', { name: 'Short kaiseki' })
    expect(within(kaiseki).getByText('€95 per guest')).toBeInTheDocument()
    expect(within(kaiseki).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Sea bream, kelp-cured'),
      expect.stringContaining('Yuzu sorbet'),
    ])

    const sashimi = screen.getByRole('region', { name: 'Sashimi' })
    const seaBream = within(sashimi).getByRole('listitem', { name: 'Sea bream, kelp-cured' })
    expect(within(seaBream).getByText('€24')).toBeInTheDocument()
    expect(within(seaBream).getByText('Contains: fish, soy')).toBeInTheDocument()
    expect(within(seaBream).queryByText('Sold out today')).not.toBeInTheDocument()
    // A dish with nothing declared says so, rather than leaving the guest to guess.
    expect(within(seaBream).queryByText('No listed allergens')).not.toBeInTheDocument()
    expect(within(screen.getByRole('listitem', { name: 'Yuzu sorbet' })).getByText('No listed allergens')).toBeInTheDocument()
  })

  it('always marks one entry of the index: the first, until a section is being read', async () => {
    await renderApp('/menu')
    await screen.findByRole('region', { name: 'Sashimi' })

    const index = within(screen.getByRole('navigation', { name: 'Menu sections' })).getAllByRole('link')
    expect(index.map((link) => [link.textContent, link.getAttribute('aria-current')])).toEqual([
      ['Set menus', 'true'],
      ['Sashimi', null],
      ['Sweets', null],
    ])
  })

  it('marks dishes the kitchen has sold out today', async () => {
    await renderApp('/menu')

    const scallop = await screen.findByRole('listitem', { name: 'Hokkaido scallop' })
    expect(within(scallop).getByText('Sold out today')).toBeInTheDocument()
  })

  it('leaves out dishes that contain an allergen the guest ticks, and says how many', async () => {
    const user = userEvent.setup()
    await renderApp('/menu')
    await screen.findByRole('region', { name: 'Sashimi' })

    await user.click(screen.getByRole('checkbox', { name: 'Fish' }))

    expect(screen.queryByRole('listitem', { name: 'Sea bream, kelp-cured' })).not.toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: 'Hokkaido scallop' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('2 items hidden')
  })

  it('folds the allergen filter behind a button that counts what is left out', async () => {
    const user = userEvent.setup()
    await renderApp('/menu')

    const toggle = await screen.findByRole('button', { name: 'Leave out allergens' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.click(screen.getByRole('checkbox', { name: 'Fish' }))

    expect(toggle).toHaveTextContent('Leave out allergens (1)')
  })

  it('closes the card with the two ways on: a table, or takeaway', async () => {
    await renderApp('/menu')

    const next = await screen.findByRole('region', { name: 'Come to the table' })
    expect(within(next).getByRole('link', { name: 'Book a table' })).toHaveAttribute('href', '/book')
    expect(within(next).getByRole('link', { name: 'Order takeaway' })).toHaveAttribute('href', '/order')
  })

  it('shows Japanese names first when the site is in Japanese', async () => {
    await i18n.changeLanguage('ja')
    await renderApp('/menu')

    const sashimi = await screen.findByRole('region', { name: 'お造り' })
    const seaBream = within(sashimi).getByRole('listitem', { name: '鯛の昆布締め' })
    expect(within(seaBream).getByText('アレルゲン：魚、大豆')).toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = await renderApp('/menu')
    await screen.findByRole('region', { name: 'Sashimi' })

    await expectNoAxeViolations(container)
  })
})
