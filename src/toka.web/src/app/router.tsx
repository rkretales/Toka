import type { QueryClient } from '@tanstack/react-query'
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  type RouterHistory,
} from '@tanstack/react-router'
import { GuestHome } from '../guest/GuestHome'
import { GuestLayout } from '../guest/GuestLayout'
import { MenuPage } from '../guest/menu/MenuPage'
import { NotFoundPage } from '../guest/NotFoundPage'

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Outlet, notFoundComponent: NotFoundPage })

// Guest site -----------------------------------------------------------------------------------
const guestRoute = createRoute({ getParentRoute: () => rootRoute, id: 'guest', component: GuestLayout })
const homeRoute = createRoute({ getParentRoute: () => guestRoute, path: '/', component: GuestHome })
const menuRoute = createRoute({ getParentRoute: () => guestRoute, path: '/menu', component: MenuPage })
// The home page and menu are where most visits land; the flows behind them load on the way in
// (hovering a link preloads them).
const bookRoute = createRoute({ getParentRoute: () => guestRoute, path: '/book', component: lazyRouteComponent(() => import('../guest/booking/BookPage'), 'BookPage') })
const payRoute = createRoute({
  getParentRoute: () => guestRoute,
  path: '/pay/$paymentId',
  component: lazyRouteComponent(() => import('../guest/booking/BookingRoutes'), 'PayRoute'),
})
const manageRoute = createRoute({ getParentRoute: () => guestRoute, path: '/booking/$token', component: lazyRouteComponent(() => import('../guest/booking/BookingRoutes'), 'ManageBookingRoute') })
const orderRoute = createRoute({ getParentRoute: () => guestRoute, path: '/order', component: lazyRouteComponent(() => import('../guest/order/OrderPage'), 'OrderPage') })
const trackOrderRoute = createRoute({ getParentRoute: () => guestRoute, path: '/order/$token', component: lazyRouteComponent(() => import('../guest/booking/BookingRoutes'), 'TrackOrderRoute') })
const cateringRoute = createRoute({
  getParentRoute: () => guestRoute,
  path: '/catering',
  component: lazyRouteComponent(() => import('../guest/catering/CateringPage'), 'CateringPage'),
})

// Staff app: loaded on first visit, so guests never download it (ADR 0010) -------------------
const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/staff/sign-in',
  component: lazyRouteComponent(() => import('../staff/SignInPage'), 'SignInPage'),
})
const staffRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/staff',
  // Who is signed in, and the restaurant's time zone, are asked for alongside the layout's code
  // rather than after it. Prefetching never throws; the layout shows any failure.
  loader: async ({ context: { queryClient } }) => {
    try {
      const [{ staffMemberQuery }, { restaurantQuery }] = await Promise.all([import('../staff/auth'), import('../guest/booking/bookingApi')])
      void queryClient.prefetchQuery(staffMemberQuery)
      void queryClient.prefetchQuery(restaurantQuery)
    } catch {
      // A chunk gone after a deploy: the page loads its own data instead.
    }
  },
  component: lazyRouteComponent(() => import('../staff/StaffLayout'), 'StaffLayout'),
  notFoundComponent: lazyRouteComponent(() => import('../staff/StaffNotFound'), 'StaffNotFound'),
})
const staffHomeRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/',
  component: lazyRouteComponent(() => import('../staff/today/TodayPage'), 'TodayPage'),
})

const soldOutRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/sold-out',
  component: lazyRouteComponent(() => import('../staff/kitchen/SoldOutPage'), 'SoldOutPage'),
})

const menuEditorRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/menu',
  component: lazyRouteComponent(() => import('../staff/menu/MenuEditorPage'), 'MenuEditorPage'),
})

const costingRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/costing',
  component: lazyRouteComponent(() => import('../staff/costing/CostingPage'), 'CostingPage'),
})

const floorRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/floor',
  validateSearch: (search: Record<string, unknown>): { date?: string } => ({ date: typeof search.date === 'string' ? search.date : undefined }),
  loaderDeps: ({ search }) => ({ date: search.date }),
  // The day's bookings and waitlist load with the page's code, and on hovering the nav link.
  loader: async ({ context: { queryClient }, deps }) => {
    try {
      const [{ floorQueries }, { restaurantQuery }, { todayIn }] = await Promise.all([import('../staff/floor/floorApi'), import('../guest/booking/bookingApi'), import('./format')])
      const date = deps.date ?? (await queryClient.ensureQueryData(restaurantQuery).then((r) => todayIn(r.timeZone)).catch(() => undefined))
      if (!date) return
      const queries = floorQueries(date)
      void queryClient.prefetchQuery(queries.day)
      void queryClient.prefetchQuery(queries.waitlist)
    } catch {
      // As above: the page loads its own data.
    }
  },
  component: lazyRouteComponent(() => import('../staff/floor/FloorRoute'), 'FloorRoute'),
})

const guestsRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/guests',
  component: lazyRouteComponent(() => import('../staff/guests/GuestsPage'), 'GuestsPage'),
})
const guestProfileRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/guests/$guestId',
  component: lazyRouteComponent(() => import('../staff/guests/GuestRoute'), 'GuestRoute'),
})

const kitchenRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/kitchen',
  component: lazyRouteComponent(() => import('../staff/kitchen/KitchenScreen'), 'KitchenScreen'),
})

const quoteRoute = createRoute({
  getParentRoute: () => guestRoute,
  path: '/catering/quote/$token',
  component: lazyRouteComponent(() => import('../guest/catering/QuoteRoute'), 'QuoteRoute'),
})
const cateringStaffRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/catering',
  component: lazyRouteComponent(() => import('../staff/catering/CateringListPage'), 'CateringListPage'),
})
const cateringEventRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/catering/$eventId',
  component: lazyRouteComponent(() => import('../staff/catering/CateringEventRoute'), 'CateringEventRoute'),
})

const reportsRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/reports',
  component: lazyRouteComponent(() => import('../staff/reports/OverviewPage'), 'OverviewPage'),
})

const menuEngineeringRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/reports/menu',
  component: lazyRouteComponent(() => import('../staff/reports/MenuEngineeringPage'), 'MenuEngineeringPage'),
})

const settingsRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/settings',
  component: lazyRouteComponent(() => import('../staff/settings/SettingsPage'), 'SettingsPage'),
})

const ordersRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/orders',
  component: lazyRouteComponent(() => import('../staff/orders/OrdersPage'), 'OrdersPage'),
})

const usersRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/users',
  component: lazyRouteComponent(() => import('../staff/users/UsersPage'), 'UsersPage'),
})
const testingRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/testing',
  component: lazyRouteComponent(() => import('../staff/testing/TestingPage'), 'TestingPage'),
})

const setPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/staff/set-password',
  component: lazyRouteComponent(() => import('../staff/users/SetPasswordPage'), 'SetPasswordPage'),
})

const routeTree = rootRoute.addChildren([
  guestRoute.addChildren([homeRoute, menuRoute, bookRoute, payRoute, manageRoute, orderRoute, trackOrderRoute, cateringRoute, quoteRoute]),
  signInRoute,
  setPasswordRoute,
  staffRoute.addChildren([staffHomeRoute, floorRoute, guestsRoute, guestProfileRoute, kitchenRoute, cateringStaffRoute, cateringEventRoute, reportsRoute, menuEngineeringRoute, settingsRoute, ordersRoute, usersRoute, testingRoute, menuEditorRoute, costingRoute, soldOutRoute]),
])

export function createAppRouter(options: { queryClient: QueryClient; history?: RouterHistory }) {
  return createRouter({
    routeTree,
    history: options.history,
    context: { queryClient: options.queryClient },
    defaultPreload: 'intent',
    // Loaders only prefetch into the query cache, which decides freshness; never hold them back.
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
  })
}

export type AppRouter = ReturnType<typeof createAppRouter>

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter
  }
}
