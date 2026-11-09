import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const report = {
  currency: 'EUR',
  from: '2026-10-07',
  to: '2026-11-03',
  sections: [
    {
      sectionId: 'grill',
      name: 'Grilled and fried',
      averagePopularityPercent: 25,
      averageMargin: 15.42,
      dishes: [
        { dishId: 'w', name: 'Wagyu sirloin', units: 40, popularityPercent: 40, averageMargin: 23.21, class: 'star' },
        { dishId: 'y', name: 'Chicken yakitori', units: 50, popularityPercent: 50, averageMargin: 8.84, class: 'ploughhorse' },
        { dishId: 'c', name: 'Black cod', units: 6, popularityPercent: 6, averageMargin: 23.19, class: 'puzzle' },
        { dishId: 't', name: 'Tempura', units: 4, popularityPercent: 4, averageMargin: 8, class: 'dog' },
      ],
    },
    { sectionId: 'sweets', name: 'Sweets', averagePopularityPercent: 100, averageMargin: 6.76, dishes: [{ dishId: 'm', name: 'Warabi mochi', units: 10, popularityPercent: 100, averageMargin: 6.76, class: 'star' }] },
  ],
}

describe('menu engineering', () => {
  it('classes each dish of a section and plots it against the section averages', async () => {
    signInAs('Manager')
    server.use(http.get('/api/staff/reports/menu-engineering', () => HttpResponse.json(report)))
    const user = userEvent.setup()
    await renderApp('/staff/reports/menu')

    expect(await screen.findByRole('img', { name: /Grilled and fried: 4 dishes/ })).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Grilled and fried dishes' })
    expect(within(table).getByRole('row', { name: /Black cod 6 6.0% €23.19 Puzzle/ })).toBeInTheDocument()
    expect(within(table).getByRole('row', { name: /Tempura 4 4.0% €8.00 Dog/ })).toBeInTheDocument()

    // The plot names its dots, so it reads without hovering.
    const plot = screen.getByRole('figure')
    for (const name of ['Wagyu sirloin', 'Chicken yakitori', 'Black cod', 'Tempura']) expect(within(plot).getByText(name)).toBeInTheDocument()
    expect(screen.getByText(/The last 28 days, 7 Oct to 3 Nov 2026\./)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Section'), 'sweets')
    expect(screen.getByRole('table', { name: 'Sweets dishes' })).toHaveTextContent('Warabi mochi')
  })

  it('plots a dish that loses money below the zero line rather than on it', async () => {
    signInAs('Manager')
    const losing = { ...report, sections: [{ ...report.sections[0], averageMargin: -2, dishes: report.sections[0].dishes.map((d) => ({ ...d, averageMargin: -4 })) }] }
    server.use(http.get('/api/staff/reports/menu-engineering', () => HttpResponse.json(losing)))
    const { container } = await renderApp('/staff/reports/menu')
    await screen.findByRole('table', { name: 'Grilled and fried dishes' })

    const dots = [...container.querySelectorAll('circle')].map((c) => Number(c.getAttribute('cy')))
    expect(dots.every((cy) => cy > 0 && cy < 64)).toBe(true)
  })

  it('has no detectable accessibility violations', async () => {
    signInAs('Manager')
    server.use(http.get('/api/staff/reports/menu-engineering', () => HttpResponse.json(report)))
    const { container } = await renderApp('/staff/reports/menu')
    await screen.findByRole('table', { name: 'Grilled and fried dishes' })

    await expectNoAxeViolations(container)
  })
})
