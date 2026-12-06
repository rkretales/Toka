import { Link, Navigate, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { LogOut, Menu, X } from 'lucide-react'
import type { CSSProperties } from 'react'
import { formatDate } from '../app/dates'
import { todayIn } from '../app/format'
import { ThemeToggle } from '../app/ThemeToggle'
import { useDisclosure } from '../app/useDisclosure'
import { useDocumentTitle } from '../app/useDocumentTitle'
import { useRestaurant } from '../guest/booking/bookingApi'
import { useFocusOnNavigate } from '../app/useFocusOnNavigate'
import { useSignOut, useStaffMember, type StaffRole } from './auth'
import { NotForRole } from './NotForRole'
import { ActionAlert } from './ui/ActionAlert'

/** Each Role sees only the screens it may use; the API enforces the same rules. */
const staffNavigation: { to: '/staff' | '/staff/floor' | '/staff/guests' | '/staff/kitchen' | '/staff/orders' | '/staff/catering' | '/staff/reports' | '/staff/menu' | '/staff/costing' | '/staff/sold-out' | '/staff/settings' | '/staff/users' | '/staff/testing'; label: string; roles: StaffRole[] }[] = [
  { to: '/staff', label: 'Today', roles: ['Manager', 'Host', 'Kitchen'] },
  { to: '/staff/floor', label: 'Floor', roles: ['Manager', 'Host'] },
  { to: '/staff/guests', label: 'Guests', roles: ['Manager', 'Host'] },
  { to: '/staff/kitchen', label: 'Kitchen', roles: ['Manager', 'Kitchen'] },
  { to: '/staff/orders', label: 'Orders', roles: ['Manager'] },
  { to: '/staff/catering', label: 'Catering', roles: ['Manager'] },
  { to: '/staff/reports', label: 'Reports', roles: ['Manager'] },
  { to: '/staff/menu', label: 'Menu', roles: ['Manager'] },
  { to: '/staff/costing', label: 'Costing', roles: ['Manager'] },
  { to: '/staff/sold-out', label: 'Sold out', roles: ['Manager', 'Kitchen'] },
  { to: '/staff/users', label: 'Users', roles: ['Manager'] },
  { to: '/staff/settings', label: 'Settings', roles: ['Manager'] },
]

/** Demo only, when the API has its hand-testing data switched on. */
const testingItem: (typeof staffNavigation)[number] = { to: '/staff/testing', label: 'Testing', roles: ['Manager', 'Host', 'Kitchen'] }

export function StaffLayout() {
  const me = useStaffMember()
  const restaurant = useRestaurant()
  const signOut = useSignOut()
  const navigate = useNavigate()
  const { open, buttonProps } = useDisclosure('staff-screens')
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  useFocusOnNavigate(pathname, '#staff-main')
  // A screen in the navigation names the tab; a page below one (a guest, an event) names itself.
  const screen = [...staffNavigation, testingItem].find((item) => pathname === item.to || pathname === `${item.to}/`)
  // A page below a screen the role may not open (an event, as a host) is named for that screen, as its notice is.
  const sectionOf = staffNavigation.find((item) => item.to !== '/staff' && pathname.startsWith(`${item.to}/`))
  const closedBelow = sectionOf && me.data && !sectionOf.roles.includes(me.data.role) ? sectionOf : null
  // An address no screen answers to is named by the not-found page shown inside.
  useDocumentTitle(screen ? `${screen.label} · Tōka staff` : closedBelow ? `${closedBelow.label} · Tōka staff` : null)
  // The restaurant's date, not the browser's: a manager abroad still sees the service day.
  const today = restaurant.data ? formatDate(todayIn(restaurant.data.timeZone), 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : ''

  if (me.isPending) {
    return (
      <main data-region="staff" className="p-6 text-s-base text-muted" aria-busy="true">
        Loading…
      </main>
    )
  }
  if (me.isError) {
    return (
      <main data-region="staff" className="p-6 text-s-base" role="alert">
        The staff app could not reach the server. Refresh to try again.
      </main>
    )
  }
  if (!me.data) return <Navigate to="/staff/sign-in" />
  const { role } = me.data
  // The screen an address belongs to, a page below it included (an event belongs to Catering).
  const section = staffNavigation.find((item) => item.to !== '/staff' && (pathname === item.to || pathname.startsWith(`${item.to}/`)))
  const closed = section && !section.roles.includes(role) ? section : null
  const screens = [...staffNavigation, ...(restaurant.data?.scenarios ? [testingItem] : [])].filter((item) => item.roles.includes(role))

  return (
    <div
      data-region="staff"
      // How much the staff bars take above the page (the folded menu bar and the top bar; the top bar alone beside the rail): side panels size to what is left.
      className="min-h-dvh bg-paper text-s-base text-ink [--staff-chrome:6.5rem] lg:grid lg:grid-cols-[13rem_1fr] lg:[--staff-chrome:3rem]"
    >
      <a href="#staff-main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-paper focus:px-3 focus:py-2">
        Skip to content
      </a>
      {/* A sidebar from lg up; below that a bar whose button unfolds the screens. */}
      <nav aria-label="Staff" className="border-b border-rule bg-surface px-3 py-1 lg:border-r lg:border-b-0 lg:py-4">
        <div className="flex items-center justify-between">
          <a
            href="/staff"
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
              event.preventDefault()
              void navigate({ to: '/staff' })
            }}
            className="block px-2 py-2 text-s-lg font-semibold lg:py-0"
          >
            Tōka <span lang="ja">灯花</span>
          </a>
          <button {...buttonProps} aria-label="Staff screens" className="grid size-10 place-items-center rounded-sm hover:bg-paper lg:hidden">
            {open ? <X size={18} strokeWidth={1.5} aria-hidden="true" /> : <Menu size={18} strokeWidth={1.5} aria-hidden="true" />}
          </button>
        </div>
        <ul
          id="staff-screens"
          style={{ '--rows-2': Math.ceil(screens.length / 2), '--rows-4': Math.ceil(screens.length / 4) } as CSSProperties}
          className={`${open ? 'grid' : 'hidden'} grid-flow-col grid-rows-[repeat(var(--rows-2),auto)] gap-1 pb-2 sm:grid-rows-[repeat(var(--rows-4),auto)] lg:mt-6 lg:block lg:space-y-1 lg:pb-0`}
        >
          {screens.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  activeOptions={{ exact: item.to === '/staff' }}
                  className="block rounded-sm px-2 py-1.5 hover:bg-paper [&.active]:bg-paper [&.active]:font-medium [&.active]:shadow-[inset_2px_0_0_var(--shu)]"
                >
                  {item.label}
                </Link>
              </li>
            ))}
        </ul>
      </nav>
      <div className="flex min-w-0 flex-col">
        <header className="flex h-12 items-center gap-4 border-b border-rule px-4">
          <p className="tabular mr-auto font-medium">{today}</p>
          <ThemeToggle labels={{ toLight: 'Use light theme', toDark: 'Use dark theme' }} />
          <p className="text-right leading-tight">
            <span className="block font-medium">{me.data.name}</span>
            <span className="block text-s-xs text-muted">{me.data.role}</span>
          </p>
          <button
            type="button"
            aria-label="Sign out"
            aria-disabled={signOut.isPending || undefined}
            onClick={() => signOut.isPending || signOut.mutate(undefined, { onSuccess: () => void navigate({ to: '/staff/sign-in' }) })}
            className="grid size-8 place-items-center rounded-sm hover:bg-surface"
          >
            <LogOut size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
          {/* Still signed in: said where the user is, and Sign out stays focused to try again. */}
          <ActionAlert error={signOut.error} subject="Sign out" onDismiss={() => signOut.reset()} />
        </header>
        <main id="staff-main" tabIndex={-1} className="min-w-0 flex-1 p-4 focus:outline-hidden">
          {closed ? <NotForRole screen={closed.label} roles={closed.roles} /> : <Outlet />}
        </main>
      </div>
    </div>
  )
}
