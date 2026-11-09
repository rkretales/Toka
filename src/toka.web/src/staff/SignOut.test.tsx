import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../test/renderApp'
import { server } from '../test/server'
import { signInAs } from '../test/staffSession'

describe('signing out', () => {
  it('says so when signing out fails, and leaves focus on Sign out to try again', async () => {
    signInAs('Host')
    server.use(http.post('/api/staff/logout', () => HttpResponse.json({ title: 'Service Unavailable', status: 503 }, { status: 503 })))
    const user = userEvent.setup()
    await renderApp('/staff')

    const signOut = await screen.findByRole('button', { name: 'Sign out' })
    await user.click(signOut)

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Sign out: \S/)
    expect(signOut).toHaveFocus()
  })
})
