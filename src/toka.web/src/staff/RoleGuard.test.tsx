import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../test/renderApp'
import { signInAs } from '../test/staffSession'

describe('screens a role may not open', () => {
  it('tells a host that Users is for managers, with the way back to Today', async () => {
    signInAs('Host')
    await renderApp('/staff/users')

    expect(await screen.findByRole('heading', { name: 'Users is not open to your role' })).toBeInTheDocument()
    expect(screen.getByText('Users is for managers. Ask a manager if you need it.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to Today' })).toHaveAttribute('href', '/staff')
    expect(screen.queryByRole('form', { name: 'Invite a user' })).not.toBeInTheDocument()
  })

  it('covers the pages below a screen, such as one catering event', async () => {
    signInAs('Kitchen')
    await renderApp('/staff/catering/e1')

    expect(await screen.findByRole('heading', { name: 'Catering is not open to your role' })).toBeInTheDocument()
  })
})
