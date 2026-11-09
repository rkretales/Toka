import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

describe('phone bookings on the floor', () => {
  it('books for a caller and warns, without blocking, when they already have a booking that day', async () => {
    signInAs('Host')
    let posted: Record<string, unknown> | undefined
    server.use(
      http.get('/api/staff/floor', () => HttpResponse.json({ date: '2026-11-10', bookings: [], resources: [] })),
      http.get('/api/staff/waitlist', () => HttpResponse.json([])),
      http.get('/api/availability', () => HttpResponse.json([{ time: '19:00', service: 'Dinner', available: true, seatsLeft: null }])),
      http.get('/api/staff/guests/lookup', () => HttpResponse.json({ id: 'g1', name: 'Mika Tanaka', tags: ['vip'], allergies: ['sesame'], preferences: 'Counter seat', visits: 6 })),
      http.post('/api/bookings', async ({ request }) => {
        posted = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(
          { id: 'b9', reference: 'TK-9ZZZ', area: 'dining-room', status: 'confirmed', startsAt: '2026-11-10T18:00:00Z', partySize: 2, depositDue: { amount: 0, currency: 'EUR' }, manageToken: 't', paymentId: null, warnings: ['same-guest-same-day'] },
          { status: 201 },
        )
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/floor?date=2026-11-10')

    await user.click(await screen.findByRole('button', { name: 'Phone booking' }))
    const form = await screen.findByRole('form', { name: 'Phone booking' })
    await user.type(within(form).getByLabelText('Name'), 'Mika Tanaka')
    await user.type(within(form).getByLabelText('Email'), 'mika@example.com')
    await user.tab()
    expect(await within(form).findByText('Returning guest, 6 visits · VIP · Allergy on file: Sesame · Counter seat')).toBeInTheDocument()
    // What is on file is ticked for this booking, alongside anything the caller adds.
    expect(within(form).getByRole('checkbox', { name: 'Sesame' })).toBeChecked()
    await user.selectOptions(await within(form).findByLabelText('Time'), '19:00')
    await user.click(within(form).getByRole('button', { name: 'Book' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Booked TK-9ZZZ for Mika Tanaka. Note: this guest already has another booking that day.')
    expect(posted).toMatchObject({ area: 'dining-room', date: '2026-11-10', time: '19:00', partySize: 2, guest: { name: 'Mika Tanaka', email: 'mika@example.com' }, allergies: ['sesame'] })
  })
})
