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
    // The sheet opens on its heading, so it is announced by name before its first field.
    expect(within(form).getByRole('heading', { name: 'Phone booking' })).toHaveFocus()
    await user.type(within(form).getByLabelText('Name'), 'Mika Tanaka')
    await user.type(within(form).getByLabelText('Email'), 'mika@example.com')
    await user.tab()
    expect(await within(form).findByText('Returning guest, 6 visits · VIP · Allergy on file: Sesame · Counter seat')).toBeInTheDocument()
    // What is on file is ticked for this booking, alongside anything the caller adds.
    expect(within(form).getByRole('checkbox', { name: 'Sesame' })).toBeChecked()
    await user.selectOptions(await within(form).findByLabelText('Time'), '19:00')
    await user.click(within(form).getByRole('button', { name: 'Book' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Booked TK-9ZZZ for Mika Tanaka, Tue 10 Nov at 19:00. Note: this guest already has another booking that day.')
    expect(posted).toMatchObject({ area: 'dining-room', date: '2026-11-10', time: '19:00', partySize: 2, guest: { name: 'Mika Tanaka', email: 'mika@example.com' }, allergies: ['sesame'] })
  })

  it('says a time taken meanwhile at Time, with focus there', async () => {
    signInAs('Host')
    server.use(
      http.get('/api/staff/floor', () => HttpResponse.json({ date: '2026-11-10', bookings: [], resources: [] })),
      http.get('/api/staff/waitlist', () => HttpResponse.json([])),
      http.get('/api/availability', () => HttpResponse.json([{ time: '19:00', service: 'Dinner', available: true, seatsLeft: null }, { time: '20:00', service: 'Dinner', available: true, seatsLeft: null }])),
      http.get('/api/staff/guests/lookup', () => new HttpResponse(null, { status: 404 })),
      http.post('/api/bookings', () => HttpResponse.json({ title: 'That time has just been taken.', status: 409, code: 'booking.capacity_taken' }, { status: 409 })),
    )
    const user = userEvent.setup()
    await renderApp('/staff/floor?date=2026-11-10')

    await user.click(await screen.findByRole('button', { name: 'Phone booking' }))
    const form = await screen.findByRole('form', { name: 'Phone booking' })
    await user.type(within(form).getByLabelText('Name'), 'Ren Ito')
    await user.type(within(form).getByLabelText('Email'), 'ren@example.com')
    await user.selectOptions(await within(form).findByLabelText('Time'), '19:00')
    await user.click(within(form).getByRole('button', { name: 'Book' }))

    expect(await within(form).findByText('That time was just taken. Choose another.')).toBeInTheDocument()
    await screen.findByLabelText('Time')
    expect(within(form).getByLabelText('Time')).toHaveFocus()
    expect(within(form).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('starts on the next open day when the floor is on a closed day, and says a closed day is closed', async () => {
    signInAs('Host')
    server.use(
      http.get('/api/staff/floor', () => HttpResponse.json({ date: '2026-11-09', bookings: [], resources: [] })),
      http.get('/api/staff/waitlist', () => HttpResponse.json([])),
      // Closed on Mondays: no times at all, rather than times that are taken.
      http.get('/api/availability', ({ request }) => {
        const date = new URL(request.url).searchParams.get('date') ?? ''
        const monday = new Date(`${date}T00:00:00Z`).getUTCDay() === 1
        return HttpResponse.json(monday ? [] : [{ time: '19:00', service: 'Dinner', available: true, seatsLeft: null }])
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/floor?date=2026-11-09')

    await user.click(await screen.findByRole('button', { name: 'Phone booking' }))
    const form = await screen.findByRole('form', { name: 'Phone booking' })
    expect(await within(form).findByRole('button', { name: 'Date Tue 10 Nov 2026' })).toBeInTheDocument()
    expect(await within(form).findByRole('option', { name: '19:00' })).toBeInTheDocument()

    await user.click(within(form).getByRole('button', { name: /^Date/ }))
    await user.click(within(form).getByRole('button', { name: 'Monday 16 November 2026' }))
    expect(await within(form).findByText('Closed on Mondays.')).toBeInTheDocument()
    expect(within(form).queryByText(/No times left/)).not.toBeInTheDocument()
  })

  it('marks the fields a caller need not give as optional', async () => {
    signInAs('Host')
    server.use(
      http.get('/api/staff/floor', () => HttpResponse.json({ date: '2026-11-10', bookings: [], resources: [] })),
      http.get('/api/staff/waitlist', () => HttpResponse.json([])),
      http.get('/api/availability', () => HttpResponse.json([{ time: '19:00', service: 'Dinner', available: true, seatsLeft: null }])),
    )
    const user = userEvent.setup()
    await renderApp('/staff/floor?date=2026-11-10')

    await user.click(await screen.findByRole('button', { name: 'Phone booking' }))
    const form = await screen.findByRole('form', { name: 'Phone booking' })
    // Name and email are what a booking needs; the rest is optional.
    expect(within(form).getByLabelText('Name')).toBeInTheDocument()
    expect(within(form).getByLabelText('Email')).toBeInTheDocument()
    expect(within(form).getByLabelText('Phone (optional)')).toBeInTheDocument()
    expect(within(form).getByLabelText('Dietary notes (optional)')).toBeInTheDocument()
    expect(within(form).getByLabelText('Notes for the floor (optional)')).toBeInTheDocument()
  })

  it('names what is missing on each field before sending, and goes to the first', async () => {
    let posts = 0
    signInAs('Host')
    server.use(
      http.get('/api/staff/floor', () => HttpResponse.json({ date: '2026-11-10', bookings: [], resources: [] })),
      http.get('/api/staff/waitlist', () => HttpResponse.json([])),
      http.get('/api/availability', () => HttpResponse.json([{ time: '19:00', service: 'Dinner', available: true, seatsLeft: null }])),
      http.post('/api/bookings', () => {
        posts++
        return new HttpResponse(null, { status: 500 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/floor?date=2026-11-10')
    await user.click(await screen.findByRole('button', { name: 'Phone booking' }))
    const form = await screen.findByRole('form', { name: 'Phone booking' })

    await user.click(within(form).getByRole('button', { name: 'Book' }))

    expect(within(form).getByRole('alert')).toHaveTextContent('Check the highlighted fields.')
    expect(within(form).getByLabelText('Time')).toHaveFocus()
    expect(within(form).getByLabelText('Name')).toHaveAccessibleDescription("Enter the guest's name.")
    expect(within(form).getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(posts).toBe(0)
  })
})
