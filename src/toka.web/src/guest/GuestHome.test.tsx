import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../test/axe'
import { renderApp } from '../test/renderApp'

describe('guest home', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-03T12:00:00'))
  })
  afterEach(async () => {
    vi.useRealTimers()
    const { default: i18n } = await import('../app/i18n')
    await i18n.changeLanguage('en')
  })

  it('opens on the current Micro-season and offers a booking', async () => {
    await renderApp('/')
    expect(document.title).toBe('Kaiseki, counter and tatami rooms · Tōka 灯花')

    const masthead = screen.getByRole('region', { name: /micro-season/i })
    expect(within(masthead).getByText('楓蔦黄')).toBeInTheDocument()
    expect(within(masthead).getByText('Maple leaves and ivy turn yellow')).toBeInTheDocument()
    expect(within(masthead).getByText('2–6 November')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Book a table' }).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: 'Hours & location' })).toBeInTheDocument()
  })

  it('keeps a compact Book in the phone header on every page, the home page included', async () => {
    const user = userEvent.setup()
    await renderApp('/')

    // One word to the eye, the whole action to a screen reader; filled vermilion, as Book a table is in the wider header.
    const book = document.querySelector<HTMLAnchorElement>('[data-phone-book]')!
    expect(book).toHaveTextContent(/^Book$/)
    expect(book).toHaveAccessibleName('Book a table')
    expect(book).toHaveAttribute('href', '/book')
    expect(book).toHaveClass('bg-shu', 'text-shu-fg')
    expect(book).not.toHaveClass('border-ink')

    await user.click(screen.getAllByRole('button', { name: '日本語' })[0])
    await screen.findByRole('link', { name: 'お品書き' })
    const yoyaku = document.querySelector<HTMLAnchorElement>('[data-phone-book]')!
    expect(yoyaku).toHaveTextContent(/^予約$/)
    expect(yoyaku).toHaveAccessibleName('ご予約')
  })

  it('folds the pages behind one button on a small screen, and Escape folds them away', async () => {
    const user = userEvent.setup()
    await renderApp('/')

    const toggle = screen.getByRole('button', { name: 'Navigation' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('navigation', { name: 'Main' })).toContainElement(screen.getByRole('link', { name: 'Order' }))

    await user.keyboard('{Escape}')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
  })

  it('switches the site to Japanese and marks the page language', async () => {
    const user = userEvent.setup()
    await renderApp('/')

    // The switch is in the phone's header row and in the navigation; a browser displays one of the two, jsdom lays out neither.
    await user.click(screen.getAllByRole('button', { name: '日本語' })[0])

    expect(await screen.findByRole('link', { name: 'お品書き' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('ja')
    expect(screen.getAllByRole('button', { name: 'English' })).toHaveLength(2)
  })

  it('keeps a lost visitor inside the site, with a way on', async () => {
    await renderApp('/no-such-page')
    expect(document.title).toBe('Page not found · Tōka 灯花')

    expect(await screen.findByRole('heading', { name: 'We could not find that page' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Book a table' }).length).toBeGreaterThan(0)
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = await renderApp('/')

    await expectNoAxeViolations(container)
  })
})
