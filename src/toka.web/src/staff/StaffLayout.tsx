import { Link, Navigate, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { BarChart3, BookOpen, Calculator, CalendarRange, ChefHat, Clock, FlaskConical, LayoutGrid, LogOut, Menu, Settings, ShoppingBag, UserCog, Users, UtensilsCrossed, X, type LucideIcon } from 'lucide-react'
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
import { useClock } from './ui/useClock'

type StaffScreen = {
  to: '/staff' | '/staff/floor' | '/staff/guests' | '/staff/kitchen' | '/staff/orders' | '/staff/catering' | '/staff/reports' | '/staff/menu' | '/staff/costing' | '/staff/sold-out' | '/staff/settings' | '/staff/users' | '/staff/testing'
  label: string
  icon: LucideIcon
  roles: StaffRole[]
}

/**
 * The screens in the order a service runs, grouped as the house is: the room, the pass, the card
 * and the office. Each Role sees only the screens it may use (the API enforces the same rules),
 * and a group with nothing in it for a Role is not shown.
 */
const staffSections: { title: string; screens: StaffScreen[] }[] = [
  {
    title: 'Service',
    screens: [
      // A clock, never a sun: the sun is the theme switch's own mark in the top bar, a thumb away on the Kitchen Screen.
      { to: '/staff', label: 'Today', icon: Clock, roles: ['Manager', 'Host', 'Kitchen'] },
      { to: '/staff/floor', label: 'Floor', icon: LayoutGrid, roles: ['Manager', 'Host'] },
      { to: '/staff/guests', label: 'Guests', icon: Users, roles: ['Manager', 'Host'] },
    ],
  },
  {
    title: 'Orders & Kitchen',
    screens: [
      { to: '/staff/kitchen', label: 'Kitchen', icon: ChefHat, roles: ['Manager', 'Kitchen'] },
      { to: '/staff/orders', label: 'Orders', icon: ShoppingBag, roles: ['Manager'] },
      { to: '/staff/sold-out', label: 'Sold out', icon: UtensilsCrossed, roles: ['Manager', 'Kitchen'] },
    ],
  },
  {
    title: 'Menu & Events',
    screens: [
      { to: '/staff/menu', label: 'Menu', icon: BookOpen, roles: ['Manager'] },
      { to: '/staff/catering', label: 'Catering', icon: CalendarRange, roles: ['Manager'] },
      { to: '/staff/costing', label: 'Costing', icon: Calculator, roles: ['Manager'] },
    ],
  },
  {
    title: 'Management',
    screens: [
      { to: '/staff/reports', label: 'Reports', icon: BarChart3, roles: ['Manager'] },
      { to: '/staff/users', label: 'Users', icon: UserCog, roles: ['Manager'] },
      { to: '/staff/settings', label: 'Settings', icon: Settings, roles: ['Manager'] },
    ],
  },
]

const staffNavigation = staffSections.flatMap((section) => section.screens)

/** Demo only, when the API has its hand-testing data switched on. */
const testingItem: StaffScreen = { to: '/staff/testing', label: 'Testing', icon: FlaskConical, roles: ['Manager', 'Host', 'Kitchen'] }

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
  const todayShort = restaurant.data ? formatDate(todayIn(restaurant.data.timeZone), 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : ''
  // The restaurant's time beside its date: what every "Late 42 min" on the screens below is counted from.
  const now = useClock(restaurant.data?.timeZone)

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
  // The Kitchen Screen is five columns read at arm's length: from lg its rail folds to a narrow strip, each screen its icon over its name, and the board takes the room.
  const slim = pathname === '/staff/kitchen' || pathname === '/staff/kitchen/'
  const sections = [...staffSections, ...(restaurant.data?.scenarios ? [{ title: 'Demo', screens: [testingItem] }] : [])]
    .map((group) => ({ ...group, screens: group.screens.filter((item) => item.roles.includes(role)) }))
    .filter((group) => group.screens.length > 0)

  return (
    <div
      data-region="staff"
      // How much the staff bars take above the page (the folded menu bar and the top bar; the top bar alone beside the rail): side panels size to what is left.
      className={`min-h-dvh bg-paper text-s-base text-ink [--staff-chrome:6.5rem] lg:grid lg:[--staff-chrome:3rem] ${slim ? 'lg:grid-cols-[5rem_1fr]' : 'lg:grid-cols-[13rem_1fr]'}`}
    >
      <a href="#staff-main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-paper focus:px-3 focus:py-2">
        Skip to content
      </a>
      {/* A sidebar from lg up; below that a bar whose button unfolds the screens. */}
      <nav aria-label="Staff" className={`border-b border-rule bg-surface px-3 py-1 lg:border-r lg:border-b-0 lg:py-5 ${slim ? 'lg:px-1.5' : ''}`}>
        <div className={`flex items-center justify-between ${slim ? 'lg:justify-center' : ''}`}>
          <a
            href="/staff"
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
              event.preventDefault()
              void navigate({ to: '/staff' })
            }}
            className="flex items-baseline gap-2 rounded-sm px-2 py-2 font-serif text-s-xl leading-none font-medium lg:py-0"
          >
            {/* The house seal, as on the guest site: the two regions are one restaurant. */}
            <span aria-hidden="true" className={`size-2 self-center bg-shu ${slim ? 'lg:size-2.5' : ''}`} />
            {/* On the slim rail the seal alone stands for the house; the name stays for screen readers. */}
            <span className={slim ? 'lg:sr-only' : undefined}>Tōka</span>
            {/* The same warm muted ink as the guest wordmark's 灯花: one house, one grey. */}
            <span lang="ja" className={`text-s-lg font-normal text-muted ${slim ? 'lg:hidden' : ''}`}>
              灯花
            </span>
          </a>
          <button {...buttonProps} aria-label="Staff screens" className="grid size-10 place-items-center rounded-sm hover:bg-paper lg:hidden">
            {open ? <X size={18} strokeWidth={1.5} aria-hidden="true" /> : <Menu size={18} strokeWidth={1.5} aria-hidden="true" />}
          </button>
        </div>
        {/* A column of titled groups in the rail; unfolded on a phone they sit two across, on a tablet four. */}
        <div id="staff-screens" className={`${open ? 'grid' : 'hidden'} grid-cols-2 gap-x-3 gap-y-4 pt-1 pb-3 sm:grid-cols-4 lg:mt-7 lg:block lg:space-y-5 lg:p-0`}>
          {sections.map((group) => {
            const titleId = `staff-nav-${group.title.toLowerCase().replace(/[^a-z]+/g, '-')}`
            return (
              <div key={group.title} className={slim ? 'lg:border-t lg:border-rule lg:pt-3 lg:first:border-t-0 lg:first:pt-0' : undefined}>
                <p id={titleId} className={`px-2 pb-1 text-s-xs font-medium text-muted ${slim ? 'lg:sr-only' : ''}`}>
                  {group.title}
                </p>
                <ul aria-labelledby={titleId} className="space-y-0.5">
                  {group.screens.map((item) => (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        activeOptions={{ exact: item.to === '/staff' }}
                        // On the slim rail a screen is its icon over its name, at the small step: never an icon alone to be guessed at.
                        className={`flex min-h-8 items-center gap-2.5 rounded-sm px-2 py-1.5 transition-colors duration-150 ease-[var(--ease-out)] hover:bg-paper [&.active]:bg-paper [&.active]:font-medium [&.active]:shadow-[inset_2px_0_0_var(--shu-ink)] [&.active>svg]:text-shu-ink [&>svg]:shrink-0 [&>svg]:text-muted ${slim ? 'lg:min-h-12 lg:flex-col lg:justify-center lg:gap-1 lg:px-0.5 lg:py-1.5' : ''}`}
                      >
                        <item.icon size={slim ? 18 : 16} strokeWidth={1.5} aria-hidden="true" />
                        <span className={slim ? 'lg:text-s-xs lg:leading-none lg:whitespace-nowrap' : undefined}>{item.label}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </nav>
      <div className="flex min-w-0 flex-col">
        <header className="flex h-12 items-center gap-4 border-b border-rule px-4">
          <p className="tabular mr-auto font-medium whitespace-nowrap">
            {/* The day in full where there is room; on a phone it is shortened so the time keeps its place. */}
            <span className="max-sm:hidden">{today}</span>
            <span className="sm:hidden">{todayShort}</span>
            {now && (
              <>
                <span aria-hidden="true" className="text-muted">
                  {' · '}
                </span>
                <time dateTime={now}>{now}</time>
              </>
            )}
          </p>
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
