import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { DateField } from './DateField'
import './i18n'

function Form() {
  const [value, setValue] = useState('')
  return (
    <>
      <label id="when-label" htmlFor="when">
        When
      </label>
      <DateField id="when" className="" value={value} onChange={setValue} min="2026-11-03" max="2027-01-02" />
      <button type="button">Elsewhere</button>
    </>
  )
}

describe('date field', () => {
  it('is named by its label and the chosen date, and opens a calendar on the first open day', async () => {
    const user = userEvent.setup()
    render(<Form />)

    const field = screen.getByRole('button', { name: 'When Choose a date' })
    expect(field).toHaveAttribute('aria-expanded', 'false')
    await user.click(field)

    expect(screen.getByRole('dialog', { name: 'Choose a date' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tuesday 3 November 2026' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Thursday 12 November 2026' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'When Thu 12 Nov 2026' })).toHaveFocus()
  })

  it('closes on Escape, giving focus back, and on a click or Tab elsewhere', async () => {
    const user = userEvent.setup()
    render(<Form />)
    const field = screen.getByRole('button', { name: /^When/ })

    await user.click(field)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(field).toHaveFocus()

    await user.click(field)
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(field) // focus goes to the day
    await user.tab({ shift: true }) // to Next month: still inside
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await user.tab()
    await user.tab() // past the grid, out of the popover
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
