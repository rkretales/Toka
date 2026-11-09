import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'

describe('waitlist on the booking page', () => {
  it('offers the waitlist when every time is taken', async () => {
    let joined: unknown
    server.use(
      http.get('/api/availability', () => HttpResponse.json([{ time: '18:00', service: 'Dinner', available: false, seatsLeft: 0 }, { time: '20:45', service: 'Dinner', available: false, seatsLeft: 0 }])),
      http.post('/api/waitlist', async ({ request }) => {
        joined = await request.json()
        return HttpResponse.json({ id: 'w1' }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/book')

    await user.click(await screen.findByRole('radio', { name: /counter/i }))
    await user.click(await screen.findByRole('button', { name: 'Friday 20 November 2026' }))
    await user.type(screen.getByLabelText('Name'), 'Ren Ito')
    await user.type(screen.getByLabelText('Email'), 'ren@example.com')
    await user.click(await screen.findByRole('button', { name: 'Join the waitlist for dinner' }))

    await vi.waitFor(() =>
      expect(joined).toMatchObject({ date: '2026-11-20', service: 'Dinner', area: 'counter', partySize: 2, name: 'Ren Ito', email: 'ren@example.com' }),
    )
    expect(await screen.findByText(/on the waitlist/i)).toBeInTheDocument()
  })

  it('asks for the name and email when joining without them, and sends nothing', async () => {
    let posted = false
    server.use(
      http.get('/api/availability', () => HttpResponse.json([{ time: '18:00', service: 'Dinner', available: false, seatsLeft: 0 }])),
      http.post('/api/waitlist', () => {
        posted = true
        return HttpResponse.json({ id: 'w1' }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/book')

    await user.click(await screen.findByRole('radio', { name: /counter/i }))
    await user.click(await screen.findByRole('button', { name: 'Friday 20 November 2026' }))
    await user.click(await screen.findByRole('button', { name: 'Join the waitlist for dinner' }))

    expect(await screen.findByText('Enter your name.')).toBeInTheDocument()
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument()
    await vi.waitFor(() => expect(screen.getByLabelText('Name')).toHaveFocus())
    expect(posted).toBe(false)
  })
})
