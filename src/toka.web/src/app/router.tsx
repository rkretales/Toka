import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  type RouterHistory,
} from '@tanstack/react-router'
import { GuestHome } from '../guest/GuestHome'
import { BookPage } from '../guest/booking/BookPage'
import { ManageBookingRoute, PayRoute, TrackOrderRoute } from '../guest/booking/BookingRoutes'
import { OrderPage } from '../guest/order/OrderPage'
import { GuestLayout } from '../guest/GuestLayout'
import { MenuPage } from '../guest/menu/MenuPage'

const rootRoute = createRootRoute({ component: Outlet })

// Guest site -----------------------------------------------------------------------------------
const guestRoute = createRoute({ getParentRoute: () => rootRoute, id: 'guest', component: GuestLayout })
const homeRoute = createRoute({ getParentRoute: () => guestRoute, path: '/', component: GuestHome })
const menuRoute = createRoute({ getParentRoute: () => guestRoute, path: '/menu', component: MenuPage })
const bookRoute = createRoute({ getParentRoute: () => guestRoute, path: '/book', component: BookPage })
const payRoute = createRoute({
  getParentRoute: () => guestRoute,
  path: '/pay/$paymentId',
  component: PayRoute,
})
const manageRoute = createRoute({ getParentRoute: () => guestRoute, path: '/booking/$token', component: ManageBookingRoute })
const orderRoute = createRoute({ getParentRoute: () => guestRoute, path: '/order', component: OrderPage })
const trackOrderRoute = createRoute({ getParentRoute: () => guestRoute, path: '/order/$token', component: TrackOrderRoute })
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
  component: lazyRouteComponent(() => import('../staff/StaffLayout'), 'StaffLayout'),
})
const staffHomeRoute = createRoute({
  getParentRoute: () => staffRoute,
  path: '/',
  component: lazyRouteComponent(() => import('../staff/StaffHome'), 'StaffHome'),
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
const setPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/staff/set-password',
  validateSearch: (search: Record<string, unknown>): { email: string; token: string } => ({
    email: typeof search.email === 'string' ? search.email : '',
    token: typeof search.token === 'string' ? search.token : '',
  }),
  component: lazyRouteComponent(() => import('../staff/users/SetPasswordPage'), 'SetPasswordPage'),
})

const routeTree = rootRoute.addChildren([
  guestRoute.addChildren([homeRoute, menuRoute, bookRoute, payRoute, manageRoute, orderRoute, trackOrderRoute, cateringRoute, quoteRoute]),
  signInRoute,
  setPasswordRoute,
  staffRoute.addChildren([staffHomeRoute, floorRoute, guestsRoute, guestProfileRoute, kitchenRoute, cateringStaffRoute, cateringEventRoute, reportsRoute, menuEngineeringRoute, settingsRoute, ordersRoute, usersRoute, menuEditorRoute, costingRoute, soldOutRoute]),
])

export function createAppRouter(options: { history?: RouterHistory } = {}) {
  return createRouter({ routeTree, history: options.history, defaultPreload: 'intent', scrollRestoration: true })
}

export type AppRouter = ReturnType<typeof createAppRouter>

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter
  }
}
