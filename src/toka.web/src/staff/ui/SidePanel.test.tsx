import { render, screen } from '@testing-library/react'
import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SidePanel, SidePanelLayout } from './SidePanel'

function Page() {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <nav aria-label="Staff">
        <a href="/staff">Today</a>
      </nav>
      <SidePanelLayout
        panel={
          open && (
            <SidePanel label="Edit dish" onClose={() => setOpen(false)}>
              <button type="button">Save dish</button>
            </SidePanel>
          )
        }
      >
        <button type="button" onClick={() => setOpen(true)}>
          Edit
        </button>
      </SidePanelLayout>
    </div>
  )
}

const screenIs = (narrow: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: narrow && query.includes('max-width'), media: query, addEventListener: () => {}, removeEventListener: () => {} }))

describe('side panel', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('on a phone, where it covers the page, leaves nothing behind it to tab or read to until it closes', async () => {
    screenIs(true)
    const user = userEvent.setup()
    render(<Page />)

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('button', { name: 'Edit', hidden: true }).closest('[inert]')).not.toBeNull()
    expect(screen.getByRole('navigation', { hidden: true }).closest('[inert]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Save dish' }).closest('[inert]')).toBeNull()
    // Over the page it is a modal dialog, announced as one.
    expect(screen.getByRole('dialog', { name: 'Edit dish' })).toHaveAttribute('aria-modal', 'true')

    await user.keyboard('{Escape}')
    expect(document.querySelector('[inert]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Edit' })).toHaveFocus()
  })

  it('beside the page, from md up, leaves the page usable', async () => {
    screenIs(false)
    const user = userEvent.setup()
    render(<Page />)

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    expect(document.querySelector('[inert]')).toBeNull()
    expect(screen.getByRole('complementary', { name: 'Edit dish' })).not.toHaveAttribute('aria-modal')
  })
})
