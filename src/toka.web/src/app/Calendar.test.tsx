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

/** Past the two month buttons, which stay focusable even at the ends of the window, into the grid. */
async function tabIntoGrid(user: ReturnType<typeof userEvent.setup>) {
  await user.tab()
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

  it('marks today, whether or not it can be chosen', () => {
    render(<Calendar value="" onChange={() => {}} min="2026-11-03" max="2027-01-02" today="2026-11-09" isAvailable={notMonday} />)

    expect(day('Monday 9 November 2026')).toHaveAttribute('aria-current', 'date')
    expect(day('Tuesday 10 November 2026')).not.toHaveAttribute('aria-current')
  })

  it('keeps closed days and days outside the window focusable but not choosable', async () => {
    const user = userEvent.setup()
    render(<Chooser />)

    await tabIntoGrid(user)
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(day('Tuesday 3 November 2026')).toHaveFocus() // the window starts on the 3rd
    expect(screen.getByRole('button', { name: 'Previous month' })).toHaveAttribute('aria-disabled', 'true')

    expect(day('Monday 9 November 2026')).toHaveAttribute('aria-disabled', 'true')
    expect(day('Monday 2 November 2026')).toHaveAttribute('aria-disabled', 'true')
    await user.click(day('Monday 9 November 2026'))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('keeps focus on the month button at the end of the window, and in place after an edge key', async () => {
    const user = userEvent.setup()
    render(<Chooser />)
    await tabIntoGrid(user)
    await user.keyboard('{ArrowLeft}') // already on the first day: nothing moves

    const next = screen.getByRole('button', { name: 'Next month' })
    await user.click(next)
    await user.click(next)
    expect(screen.getByText('January 2027')).toBeInTheDocument()
    expect(next).toHaveAttribute('aria-disabled', 'true')
    await user.click(next)
    expect(screen.getByText('January 2027')).toBeInTheDocument()
    expect(next).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(screen.getByRole('button', { name: 'Previous month' })).toHaveFocus()
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = render(<Chooser initial="2026-11-10" />)

    await expectNoAxeViolations(container)
  })
})
