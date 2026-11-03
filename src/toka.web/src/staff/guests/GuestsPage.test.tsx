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
    expect(within(profileRegion).getByText('Allergy: sesame')).toBeInTheDocument()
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

  it('has no detectable accessibility violations', async () => {
    signInAs('Manager')
    serve(true)
    const { container } = await renderApp('/staff/guests/g1')
    await screen.findByRole('region', { name: 'Mika Tanaka' })

    await expectNoAxeViolations(container)
  })
})
