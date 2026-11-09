import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const users = [
  { id: 'u1', name: 'Aiko Mori', email: 'aiko.mori@toka.test', role: 'Manager', disabled: false, invited: false },
  { id: 'u2', name: 'Lena Fischer', email: 'lena.fischer@toka.test', role: 'Host', disabled: false, invited: false },
  { id: 'u3', name: 'Mika Laine', email: 'mika@toka.test', role: 'Kitchen', disabled: true, invited: true },
]

describe('staff users', () => {
  let calls: { method: string; path: string; body: unknown }[]
  beforeEach(() => {
    calls = []
    signInAs('Manager')
    const record = async ({ request }: { request: Request }) => {
      const text = await request.text()
      calls.push({ method: request.method, path: new URL(request.url).pathname, body: text ? JSON.parse(text) : null })
      return request.method === 'POST' && new URL(request.url).pathname === '/api/staff/users' ? HttpResponse.json({ id: 'u4' }, { status: 201 }) : new HttpResponse(null, { status: 204 })
    }
    server.use(
      http.get('/api/staff/users', () => HttpResponse.json(users)),
      http.post('/api/staff/users', record),
      http.put('/api/staff/users/:id/role', record),
      http.post('/api/staff/users/:id/:action', record),
    )
  })

  it('changes a role, disables and restores accounts, but never the signed-in manager', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/users')

    const table = await screen.findByRole('table', { name: 'Staff users' })
    const own = await within(table).findByRole('row', { name: /Aiko Mori/ })
    expect(within(own).queryByRole('combobox')).not.toBeInTheDocument()
    expect(own).toHaveTextContent('You')

    const lena = within(table).getByRole('row', { name: /Lena Fischer/ })
    await user.selectOptions(within(lena).getByLabelText('Role for Lena Fischer'), 'Kitchen')
    // Choosing a role sends nothing yet; Save does.
    expect(calls).toEqual([])
    await user.click(within(lena).getByRole('button', { name: 'Save role for Lena Fischer' }))
    expect(await screen.findByText("Lena Fischer's role is now Kitchen.")).toBeInTheDocument()
    await user.click(within(lena).getByRole('button', { name: 'Disable Lena Fischer' }))
    // Disabling signs them out, so it asks first; keeping them leaves focus on Disable.
    await user.click(within(lena).getByRole('button', { name: 'Keep Lena Fischer' }))
    await vi.waitFor(() => expect(within(lena).getByRole('button', { name: 'Disable Lena Fischer' })).toHaveFocus())
    await user.click(within(lena).getByRole('button', { name: 'Disable Lena Fischer' }))
    await user.click(within(lena).getByRole('button', { name: 'Yes, disable Lena Fischer' }))
    const mika = within(table).getByRole('row', { name: /Mika Laine/ })
    expect(mika).toHaveTextContent('Disabled') // disabled outranks invited
    await user.click(within(mika).getByRole('button', { name: 'Restore Mika Laine' }))

    await vi.waitFor(() =>
      expect(calls).toEqual([
        { method: 'PUT', path: '/api/staff/users/u2/role', body: { role: 'Kitchen' } },
        { method: 'POST', path: '/api/staff/users/u2/disable', body: null },
        { method: 'POST', path: '/api/staff/users/u3/enable', body: null },
      ]),
    )
  })

  it('names the person when a change of role fails', async () => {
    server.use(http.put('/api/staff/users/:id/role', () => HttpResponse.json({ title: 'Server error', status: 500 }, { status: 500 })))
    const user = userEvent.setup()
    await renderApp('/staff/users')

    const lena = await screen.findByRole('row', { name: /Lena Fischer/ })
    await user.selectOptions(within(lena).getByLabelText('Role for Lena Fischer'), 'Kitchen')
    await user.click(within(lena).getByRole('button', { name: 'Save role for Lena Fischer' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Role for Lena Fischer/)
    // Refused, the choice and Save stay, to try again.
    expect(within(lena).getByLabelText('Role for Lena Fischer')).toHaveValue('Kitchen')
    expect(within(lena).getByRole('button', { name: 'Save role for Lena Fischer' })).toHaveFocus()
  })

  it('sends an invitation again to someone who has not set a password', async () => {
    server.use(http.get('/api/staff/users', () => HttpResponse.json([...users, { id: 'u5', name: 'Ola Berg', email: 'ola@toka.test', role: 'Host', disabled: false, invited: true }])))
    const user = userEvent.setup()
    await renderApp('/staff/users')

    await user.click(await screen.findByRole('button', { name: 'Resend invitation to Ola Berg' }))

    await vi.waitFor(() => expect(calls).toContainEqual({ method: 'POST', path: '/api/staff/users/u5/invitation', body: null }))
    expect(await screen.findByText('Invitation sent again to Ola Berg.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resend invitation to Mika Laine' })).not.toBeInTheDocument() // disabled
  })

  it('invites someone by email', async () => {
    const user = userEvent.setup()
    await renderApp('/staff/users')

    const form = await screen.findByRole('form', { name: 'Invite a user' })
    await user.type(within(form).getByLabelText('Name'), 'Rui Costa')
    await user.type(within(form).getByLabelText('Email'), 'rui@toka.test')
    await user.selectOptions(within(form).getByLabelText('Role'), 'Host')
    await user.click(within(form).getByRole('button', { name: 'Send invitation' }))

    await vi.waitFor(() => expect(calls).toContainEqual({ method: 'POST', path: '/api/staff/users', body: { name: 'Rui Costa', email: 'rui@toka.test', role: 'Host' } }))
    const sent = await within(form).findByRole('status')
    expect(sent).toHaveTextContent('Invitation sent to rui@toka.test')
    // The button was disabled while sending; focus goes to the note, not the page.
    await vi.waitFor(() => expect(sent).toHaveFocus())
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = await renderApp('/staff/users')
    await screen.findByRole('row', { name: /Lena Fischer/ })

    await expectNoAxeViolations(container)
  })
})
