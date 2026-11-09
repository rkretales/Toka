import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import i18n from '../../app/i18n'
import { pinToday } from '../../test/clock'
import { expectNoAxeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'
import { server } from '../../test/server'

const packages = [
  { id: 'p1', name: { en: 'Sushi platters', ja: '寿司盛り合わせ' }, description: { en: 'Nigiri and maki for sharing.', ja: '握りと巻物' }, pricePerGuest: { amount: 38, currency: 'EUR' }, minGuests: 10 },
  { id: 'p2', name: { en: 'Bento lunch', ja: '弁当' }, description: { en: 'One lacquered box each.', ja: '' }, pricePerGuest: { amount: 29, currency: 'EUR' }, minGuests: 10 },
]

async function fillEnquiry(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /^Date / }))
  await user.click(screen.getByRole('button', { name: 'Friday 20 November 2026' }))
  await user.type(screen.getByLabelText('Address'), 'Harbour Hall, Quay 4')
  await user.type(screen.getByLabelText('Name'), 'Hana Ito')
  await user.type(screen.getByLabelText('Email'), 'hana@example.com')
  await user.type(screen.getByLabelText('Phone'), '+00 800')
}

describe('catering enquiries', () => {
  let sent: Record<string, unknown>[]
  afterEach(() => i18n.changeLanguage('en'))
  beforeEach(() => {
    pinToday() // five days' notice then starts on Sunday 8 November
    sent = []
    server.use(
      http.get('/api/catering/packages', () => HttpResponse.json(packages)),
      http.post('/api/catering/enquiries', async ({ request }) => {
        sent.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ reference: 'TC-7KQ2MN' }, { status: 201 })
      }),
    )
  })

  it('shows the packages and sends an enquiry for one', async () => {
    const user = userEvent.setup()
    await renderApp('/catering')

    expect(await screen.findByRole('heading', { name: 'Sushi platters' })).toBeInTheDocument()
    expect(screen.getByText('€38.00 per guest')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Package'), 'p2')
    await user.click(await screen.findByRole('button', { name: 'Date Choose a date' }))
    expect(screen.getByRole('button', { name: 'Saturday 7 November 2026' })).toHaveAttribute('aria-disabled', 'true')
    await user.click(screen.getByRole('button', { name: 'Friday 20 November 2026' }))
    expect(screen.getByRole('button', { name: 'Date Fri 20 Nov 2026' })).toHaveFocus()
    await user.clear(screen.getByLabelText('Guests'))
    await user.type(screen.getByLabelText('Guests'), '24')
    await user.type(screen.getByLabelText('Address'), 'Harbour Hall, Quay 4')
    await user.type(screen.getByLabelText('Name'), 'Hana Ito')
    await user.type(screen.getByLabelText('Email'), 'hana@example.com')
    await user.type(screen.getByLabelText('Phone'), '+00 800')
    await user.click(screen.getByRole('button', { name: 'Send enquiry' }))

    expect(await screen.findByRole('heading', { name: 'Thank you' })).toBeInTheDocument()
    expect(screen.getByText(/TC-7KQ2MN/)).toBeInTheDocument()
    expect(sent[0]).toMatchObject({ packageId: 'p2', eventDate: '2026-11-20', guests: 24, startTime: '12:00', guest: { name: 'Hana Ito', email: 'hana@example.com' } })
  })

  it('shows why an enquiry was refused', async () => {
    server.use(
      http.post('/api/catering/enquiries', () =>
        HttpResponse.json({ status: 400, code: 'catering.too_soon', title: "Catering needs at least 5 days' notice. Please choose a later date." }, { status: 400, headers: { 'Content-Type': 'application/problem+json' } }),
      ),
    )
    const user = userEvent.setup()
    await renderApp('/catering')
    await screen.findByRole('heading', { name: 'Sushi platters' })
    await fillEnquiry(user)

    await user.click(screen.getByRole('button', { name: 'Send enquiry' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Catering needs at least 5 days’ notice')
  })

  it('names each missing detail before sending, and never shows a server fault in English on the Japanese site', async () => {
    const user = userEvent.setup()
    await renderApp('/catering')
    await screen.findByRole('heading', { name: 'Sushi platters' })

    await user.click(screen.getByRole('button', { name: 'Send enquiry' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Please check the highlighted fields.')
    expect(screen.getByRole('button', { name: 'Date Choose a date' })).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Date Choose a date' })).toHaveAccessibleDescription('Choose a date.')
    expect(screen.getByLabelText('Address')).toHaveAccessibleDescription('Enter the address.')
    expect(screen.getByLabelText('Phone')).toHaveAttribute('aria-invalid', 'true')
    await user.clear(screen.getByLabelText('Guests'))
    await user.type(screen.getByLabelText('Guests'), '6')
    expect(screen.getByLabelText('Guests')).toHaveAccessibleDescription('Catering starts at 10 guests.')
    expect(sent).toEqual([])

    server.use(http.post('/api/catering/enquiries', () => HttpResponse.json({ status: 500, code: 'server.error', title: 'An error occurred while processing your request.' }, { status: 500, headers: { 'Content-Type': 'application/problem+json' } })))
    await user.clear(screen.getByLabelText('Guests'))
    await user.type(screen.getByLabelText('Guests'), '24')
    await fillEnquiry(user)
    await i18n.changeLanguage('ja')
    await user.click(screen.getByRole('button', { name: '送信する' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('エラーが発生しました。')
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = await renderApp('/catering')
    await screen.findByRole('heading', { name: 'Sushi platters' })

    await expectNoAxeViolations(container)
  })
})
