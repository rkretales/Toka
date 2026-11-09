import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { expectNoAxeViolations } from '../test/axe'
import { Calendar } from './Calendar'
import './i18n'

const notMonday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() !== 1

function Chooser({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <Calendar value={value} onChange={setValue} min="2026-11-03" max="2027-01-02" isAvailable={notMonday} />
      <output>{value}</output>
    </>
  )
}

const day = (name: string) => screen.getByRole('button', { name })

/** Past the month buttons (Previous is disabled on the first month) into the grid. */
async function tabIntoGrid(user: ReturnType<typeof userEvent.setup>) {
  await user.tab()
  await user.tab()
}

describe('calendar', () => {
  it('opens on the first day that can be chosen, Monday first, with one tab stop', async () => {
    const user = userEvent.setup()
    render(<Chooser />)

    expect(screen.getByText('November 2026')).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader')[0]).toHaveAttribute('abbr', 'Monday')
    await tabIntoGrid(user)
    expect(day('Tuesday 3 November 2026')).toHaveFocus()
  })

  it('moves by day, week and month from the keyboard and chooses with Enter', async () => {
    const user = userEvent.setup()
    render(<Chooser />)
    await tabIntoGrid(user)

    await user.keyboard('{ArrowDown}{ArrowRight}')
    expect(day('Wednesday 11 November 2026')).toHaveFocus()
    await user.keyboard('{End}')
    expect(day('Sunday 15 November 2026')).toHaveFocus()
    await user.keyboard('{PageDown}')
    expect(screen.getByText('December 2026')).toBeInTheDocument()
    expect(day('Tuesday 15 December 2026')).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(screen.getByRole('status')).toHaveTextContent('2026-12-15')
    expect(day('Tuesday 15 December 2026').closest('td')).toHaveAttribute('aria-selected', 'true')
  })

  it('keeps closed days and days outside the window focusable but not choosable', async () => {
    const user = userEvent.setup()
    render(<Chooser />)

    await tabIntoGrid(user)
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(day('Tuesday 3 November 2026')).toHaveFocus() // the window starts on the 3rd
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled()

    expect(day('Monday 9 November 2026')).toHaveAttribute('aria-disabled', 'true')
    expect(day('Monday 2 November 2026')).toHaveAttribute('aria-disabled', 'true')
    await user.click(day('Monday 9 November 2026'))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = render(<Chooser initial="2026-11-10" />)

    await expectNoAxeViolations(container)
  })
})
