import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../test/renderApp'
import { signInAs } from '../test/staffSession'

describe('staff frame', () => {
  it('names the tab after the screen', async () => {
    signInAs('Manager')
    await renderApp('/staff/settings')

    await screen.findByRole('navigation', { name: 'Staff' })
    expect(document.title).toBe('Settings · Tōka staff')
  })

  it('keeps an unknown staff address inside the staff app', async () => {
    signInAs('Manager')
    await renderApp('/staff/no-such-screen')

    expect(await screen.findByRole('heading', { name: 'No such screen' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Staff' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Today' })).toHaveAttribute('href', '/staff')
    expect(document.title).toBe('Not found · Tōka staff')
  })
})
