import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../test/server'
import { expectNoAxeViolations } from '../test/axe'
import { renderApp } from '../test/renderApp'

const unauthorized = () =>
  HttpResponse.json({ status: 401, title: 'Sign in to continue.', code: 'auth.required' }, { status: 401, headers: { 'Content-Type': 'application/problem+json' } })

describe('staff sign-in', () => {
  it('sends a visitor who is not signed in to the sign-in page', async () => {
    server.use(http.get('/api/staff/me', unauthorized))

    await renderApp('/staff')

    expect(await screen.findByRole('heading', { name: 'Staff sign-in' })).toBeInTheDocument()
    // The door has the house's own theme switch, and the email field shows the shape of a staff address.
    expect(screen.getByRole('button', { name: /Use (dark|light) theme/ })).toBeInTheDocument()
    expect(screen.getByLabelText('Email address')).toHaveAttribute('placeholder', 'name@toka.test')
  })

  it('offers demo logins only when the restaurant runs in demo mode', async () => {
    server.use(
      http.get('/api/staff/me', unauthorized),
      http.get('/api/restaurant', () => HttpResponse.json({ name: 'Tōka', currency: 'EUR', timeZone: 'Europe/Amsterdam', demo: false })),
    )

    await renderApp('/staff/sign-in')

    expect(await screen.findByRole('heading', { name: 'Staff sign-in' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Demo accounts' })).not.toBeInTheDocument()
  })

  it('signs in with one click as a demo role and shows who is signed in', async () => {
    let signedIn = false
    let csrfHeader: string | null = null
    server.use(
      http.get('/api/staff/me', () =>
        signedIn ? HttpResponse.json({ name: 'Lena Fischer', email: 'lena.fischer@toka.test', role: 'Host' }) : unauthorized(),
      ),
      http.post('/api/staff/demo-login/host', ({ request }) => {
        csrfHeader = request.headers.get('X-Toka-Request')
        signedIn = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/sign-in')

    await user.click(await screen.findByRole('button', { name: /sign in as host/i }))

    expect(await screen.findByText('Lena Fischer')).toBeInTheDocument()
    expect(screen.getByText('Host')).toBeInTheDocument()
    expect(csrfHeader).toBe('1')
  })

  it('shows the server message when a password sign-in fails', async () => {
    server.use(
      http.get('/api/staff/me', unauthorized),
      http.post('/api/staff/login', () =>
        HttpResponse.json(
          { status: 401, title: 'The email address or password is incorrect.', code: 'auth.invalid_credentials' },
          { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    const user = userEvent.setup()
    await renderApp('/staff/sign-in')

    await user.type(await screen.findByLabelText('Email address'), 'aiko.mori@toka.test')
    await user.type(screen.getByLabelText('Password'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The email address or password is incorrect.')
  })

  it('has no detectable accessibility violations', async () => {
    server.use(http.get('/api/staff/me', unauthorized))
    const { container } = await renderApp('/staff/sign-in')
    await screen.findByRole('heading', { name: 'Staff sign-in' })

    await expectNoAxeViolations(container)
  })
})
