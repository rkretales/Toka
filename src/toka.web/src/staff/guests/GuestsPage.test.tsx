import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'
import { signInAs } from '../../test/staffSession'

const eur = (amount: number) => ({ amount, currency: 'EUR' })
const rows = (withSpend: boolean) => [
  { id: 'g1', name: 'Mika Tanaka', email: 'mika@example.com', visits: 6, lastVisit: '2026-10-30', tags: ['vip', 'regular'], spend: withSpend ? eur(1240) : null },
]
const profile = (withSpend: boolean) => ({
  id: 'g1',
  name: 'Mika Tanaka',
  email: 'mika@example.com',
  phone: '+00 600',
  language: 'ja',
  tags: ['vip', 'regular'],
  allergies: ['sesame'],
  notes: 'Prefers the counter.',
  preferences: '',
  marketingConsentAt: null,
  noShows: 1,
  spend: withSpend ? eur(1240) : null,
  history: [{ reference: 'TK-7KQ2', date: '2026-10-30', localTime: '19:00', area: 'counter', status: 'completed', partySize: 2, spend: withSpend ? eur(330) : null }],
})

function serve(withSpend: boolean) {
  server.use(
    http.get('/api/staff/guests', () => HttpResponse.json(rows(withSpend))),
    http.get('/api/staff/guests/g1', () => HttpResponse.json(profile(withSpend))),
  )
}

describe('guest book', () => {
  it('finds a guest and opens their profile with allergies, tags and history', async () => {
    signInAs('Host')
    serve(false)
    const user = userEvent.setup()
    await renderApp('/staff/guests')

    await user.click(await screen.findByRole('link', { name: 'Mika Tanaka' }))

    const profileRegion = await screen.findByRole('region', { name: 'Mika Tanaka' })
    expect(within(profileRegion).getByText('Allergy: Sesame')).toBeInTheDocument()
    const tags = within(profileRegion).getByRole('list', { name: 'Tags' })
    expect(within(tags).getByText('VIP')).toBeInTheDocument()
    expect(within(tags).getByText('Regular')).toBeInTheDocument()
    expect(within(profileRegion).getByText('1 no-show')).toBeInTheDocument()
    expect(within(profileRegion).getByRole('row', { name: /TK-7KQ2/ })).toBeInTheDocument()
  })

  it('shows spend to managers only', async () => {
    signInAs('Host')
    serve(false)
    await renderApp('/staff/guests')
    const table = await screen.findByRole('table', { name: 'Guests' })
    expect(within(table).queryByRole('columnheader', { name: 'Spend' })).not.toBeInTheDocument()
  })

  it('shows fifty guests at a time, latest visit first, and says when that is everyone', async () => {
    signInAs('Host')
    const everyone = Array.from({ length: 63 }, (_, i) => ({ id: `g${i}`, name: `Guest ${String(i).padStart(2, '0')}`, email: null, visits: 1, lastVisit: null, tags: [], spend: null }))
    const asked: string[] = []
    server.use(
      http.get('/api/staff/guests', ({ request }) => {
        const url = new URL(request.url)
        asked.push(url.search)
        const skip = Number(url.searchParams.get('skip') ?? 0)
        return HttpResponse.json(everyone.slice(skip, skip + 50))
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/guests')

    const table = await screen.findByRole('table', { name: 'Guests' })
    await within(table).findByRole('link', { name: 'Guest 49' })
    expect(within(table).getAllByRole('link')).toHaveLength(50)
    expect(screen.getByRole('status')).toHaveTextContent('Showing 50 guests')

    await user.click(screen.getByRole('button', { name: 'Show 50 more' }))

    await within(table).findByRole('link', { name: 'Guest 62' })
    expect(within(table).getAllByRole('link')).toHaveLength(63)
    expect(asked.at(-1)).toBe('?search=&sort=recent&skip=50')
    expect(screen.getByRole('status')).toHaveTextContent('Showing all 63 guests')
    expect(screen.queryByRole('button', { name: /more/ })).not.toBeInTheDocument()
  })

  it('formats the last visit as a date', async () => {
    signInAs('Host')
    serve(false)
    await renderApp('/staff/guests')

    const row = await screen.findByRole('row', { name: /Mika Tanaka/ })
    expect(row).toHaveTextContent('30 Oct 2026')
  })

  it('lets a manager anonymise a guest after confirming', async () => {
    signInAs('Manager')
    serve(true)
    let anonymised = false
    server.use(
      http.post('/api/staff/guests/g1/anonymise', () => {
        anonymised = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/guests/g1')

    await user.click(await screen.findByRole('button', { name: 'Anonymise' }))
    const confirm = screen.getByRole('group', { name: /cannot be undone/i })
    await user.click(within(confirm).getByRole('button', { name: 'Anonymise Mika Tanaka' }))

    await vi.waitFor(() => expect(anonymised).toBe(true))
  })

  it('asks before merging into a profile named with its email', async () => {
    signInAs('Manager')
    serve(true)
    let merged: unknown
    server.use(
      http.get('/api/staff/guests', () => HttpResponse.json([...rows(true), { id: 'g2', name: 'Mika Tanaka', email: 'mika.t@example.org', visits: 1, lastVisit: null, tags: [], spend: null }])),
      http.post('/api/staff/guests/g1/merge', async ({ request }) => {
        merged = await request.json()
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/guests/g1')

    await user.type(await screen.findByRole('searchbox'), 'Mika')
    await user.click(await screen.findByRole('button', { name: 'Merge into Mika Tanaka, mika.t@example.org' }))
    const question = screen.getByRole('group', { name: /cannot be undone/i })
    await vi.waitFor(() => expect(within(question).getByText(/cannot be undone/i)).toHaveFocus())
    expect(merged).toBeUndefined()

    await user.click(within(question).getByRole('button', { name: 'Yes, merge' }))
    await vi.waitFor(() => expect(merged).toEqual({ intoGuestId: 'g2' }))
  })

  it('names a failed merge by the profile email too, since guests can share a name', async () => {
    signInAs('Manager')
    serve(true)
    server.use(
      http.get('/api/staff/guests', () => HttpResponse.json([...rows(true), { id: 'g2', name: 'Mika Tanaka', email: 'mika.t@example.org', visits: 1, lastVisit: null, tags: [], spend: null }])),
      http.post('/api/staff/guests/g1/merge', () => HttpResponse.json({ title: 'Service Unavailable', status: 503 }, { status: 503 })),
    )
    const user = userEvent.setup()
    await renderApp('/staff/guests/g1')

    await user.type(await screen.findByRole('searchbox'), 'Mika')
    await user.click(await screen.findByRole('button', { name: 'Merge into Mika Tanaka, mika.t@example.org' }))
    await user.click(screen.getByRole('button', { name: 'Yes, merge' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Merge into Mika Tanaka \(mika\.t@example\.org\): \S/)
  })

  it('asks with focus on the question, and names the guest when anonymising fails', async () => {
    signInAs('Manager')
    serve(true)
    server.use(http.post('/api/staff/guests/g1/anonymise', () => HttpResponse.json({ title: 'Service Unavailable', status: 503 }, { status: 503 })))
    const user = userEvent.setup()
    await renderApp('/staff/guests/g1')

    await user.click(await screen.findByRole('button', { name: 'Anonymise' }))
    const confirm = screen.getByRole('group', { name: /cannot be undone/i })
    await vi.waitFor(() => expect(within(confirm).getByText(/cannot be undone/i)).toHaveFocus())
    await user.click(within(confirm).getByRole('button', { name: 'Anonymise Mika Tanaka' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Anonymise Mika Tanaka/)
    expect(within(confirm).getByRole('button', { name: 'Anonymise Mika Tanaka' })).toHaveFocus()

    await user.click(within(confirm).getByRole('button', { name: 'Keep' }))
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Anonymise' })).toHaveFocus())
  })

  it('says when the notes are saved, and keeps focus on Save', async () => {
    signInAs('Host')
    serve(false)
    let saved: unknown
    server.use(
      http.put('/api/staff/guests/g1', async ({ request }) => {
        saved = await request.json()
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    await renderApp('/staff/guests/g1')

    const form = await screen.findByRole('form', { name: 'Guest notes' })
    await user.click(within(form).getByRole('checkbox', { name: 'Press' }))
    const save = within(form).getByRole('button', { name: 'Save' })
    await user.click(save)

    expect(await screen.findByText('Notes for Mika Tanaka saved.')).toBeInTheDocument()
    expect(saved).toMatchObject({ tags: ['vip', 'press'] })
    await vi.waitFor(() => expect(within(screen.getByRole('form', { name: 'Guest notes' })).getByRole('button', { name: 'Save' })).toHaveFocus())
  })

  it('has no detectable accessibility violations', async () => {
    signInAs('Manager')
    serve(true)
    const { container } = await renderApp('/staff/guests/g1')
    await screen.findByRole('region', { name: 'Mika Tanaka' })

    await expectNoAxeViolations(container)
  })
})
