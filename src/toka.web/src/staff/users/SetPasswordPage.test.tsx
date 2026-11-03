import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'

const link = '/staff/set-password?email=mika%40toka.test&token=abc_123'

describe('set password', () => {
  it('sets a password from the invitation link and points to sign-in', async () => {
    let sent: unknown = null
    server.use(
      http.post('/api/staff/set-password', async ({ request }) => {
        sent = await request.json()
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    await renderApp(link)

    expect(await screen.findByRole('heading', { name: 'Choose a password' })).toBeInTheDocument()
    expect(screen.getByText('mika@toka.test')).toBeInTheDocument()
    await user.type(screen.getByLabelText('New password'), 'Lantern-and-cedar-42')
    await user.type(screen.getByLabelText('Repeat it'), 'Lantern-and-cedar-42')
    await user.click(screen.getByRole('button', { name: 'Set password' }))

    await vi.waitFor(() => expect(sent).toEqual({ email: 'mika@toka.test', token: 'abc_123', password: 'Lantern-and-cedar-42' }))
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/staff/sign-in')
  })

  it('catches a mistyped repeat before sending, and shows why a link failed', async () => {
    server.use(
      http.post('/api/staff/set-password', () =>
        HttpResponse.json({ status: 400, code: 'auth.invalid_token', title: 'This link has expired or has already been used. Ask a Manager for a new invitation.' }, { status: 400, headers: { 'Content-Type': 'application/problem+json' } }),
      ),
    )
    const user = userEvent.setup()
    await renderApp(link)

    await user.type(await screen.findByLabelText('New password'), 'Lantern-and-cedar-42')
    await user.type(screen.getByLabelText('Repeat it'), 'Lantern-and-cedar-24')
    await user.click(screen.getByRole('button', { name: 'Set password' }))
    expect(screen.getByLabelText('Repeat it')).toHaveAccessibleDescription('The two passwords differ.')

    await user.clear(screen.getByLabelText('Repeat it'))
    await user.type(screen.getByLabelText('Repeat it'), 'Lantern-and-cedar-42')
    await user.click(screen.getByRole('button', { name: 'Set password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('already been used')
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = await renderApp(link)
    await screen.findByRole('heading', { name: 'Choose a password' })

    await expectNoAxeViolations(container)
  })
})
