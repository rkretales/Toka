import { Link } from '@tanstack/react-router'
import { ArrowRight, CircleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { addDays, formatDate } from '../../app/dates'
import { nowIn, todayIn } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { useStaffMember, type StaffRole } from '../auth'
import { useCateringEvents } from '../catering/cateringAdminApi'
import { useFloor, type FloorBooking } from '../floor/floorApi'
import { isOpen, useKitchenOrders } from '../kitchen/kitchenApi'

/** Lunch is served until mid-afternoon; anything booked from 16:00 is dinner. */
const dinnerFrom = '16:00'

const plural = (count: number, one: string, other: string) => `${count} ${count === 1 ? one : other}`

/**
 * Where a shift starts: the day in figures and the few things that need someone, each with the
 * screen that deals with it. Every Role sees only what it may open.
 */
export function TodayPage() {
  const role = useStaffMember().data?.role
  const restaurant = useRestaurant()
  if (!role || !restaurant.data) return <p className="text-muted">Loading the day…</p>

  const { timeZone } = restaurant.data
  const today = todayIn(timeZone)
  const can = (...roles: StaffRole[]) => roles.includes(role)

  return (
    <div className="max-w-6xl space-y-8">
      <header>
        <h1 className="text-s-xl font-semibold">Today</h1>
        <p className="text-muted">{formatDate(today, 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      </header>
      {can('Manager', 'Host') && <FrontOfHouse date={today} now={nowIn(timeZone)} />}
      <div className="grid gap-8 lg:grid-cols-2">
        {can('Manager', 'Kitchen') && <Orders date={today} />}
        {can('Manager') && <Catering today={today} />}
      </div>
    </div>
  )
}

function FrontOfHouse({ date, now }: { date: string; now: string }) {
  const { day, waitlist } = useFloor(date)
  if (day.isPending) return <p className="text-muted">Loading the floor…</p>
  if (day.isError) return <p role="alert">The floor could not be loaded. Refresh to try again.</p>

  const live = day.data.bookings.filter((b) => b.status !== 'cancelled' && b.status !== 'no-show' && b.status !== 'pending-payment')
  const lunch = live.filter((b) => b.localTime < dinnerFrom)
  const dinner = live.filter((b) => b.localTime >= dinnerFrom)
  const covers = (bookings: FloorBooking[]) => bookings.reduce((sum, b) => sum + b.partySize, 0)
  const waiting = (waitlist.data ?? []).filter((w) => w.status === 'waiting' || w.status === 'contacted')
  const comingNext = live.filter((b) => b.status === 'confirmed' || b.status === 'arrived').sort((a, b) => a.localTime.localeCompare(b.localTime))
  const allergies = live.filter((b) => b.allergies.length > 0 && b.status !== 'completed').sort((a, b) => a.localTime.localeCompare(b.localTime))

  return (
    <div className="space-y-8">
      <Panel title="Service" link={{ to: '/staff/floor', label: 'Open the floor' }}>
        <dl className="grid gap-px overflow-hidden rounded-sm border border-rule bg-rule sm:grid-cols-3">
          <Figure term="Lunch" value={plural(covers(lunch), 'cover', 'covers')} note={plural(lunch.length, 'booking', 'bookings')} />
          <Figure term="Dinner" value={plural(covers(dinner), 'cover', 'covers')} note={plural(dinner.length, 'booking', 'bookings')} />
          <Figure term="Waitlist" value={`${waiting.length} waiting`} note={`${waiting.filter((w) => w.canSeatNow).length} can be seated now`} />
        </dl>
      </Panel>

      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="coming-next-title" className="space-y-2">
          <h2 id="coming-next-title" className="text-s-lg font-semibold">
            Coming next
          </h2>
          {comingNext.length === 0 ? (
            <p className="text-muted">Nobody else is booked in today.</p>
          ) : (
            <ul aria-label="Coming next" className="tabular divide-y divide-rule border-y border-rule">
              {comingNext.slice(0, 8).map((b) => (
                <li key={b.id} className="grid grid-cols-[3.5rem_1fr_auto] items-baseline gap-x-3 py-2">
                  <span className="font-medium">{b.localTime}</span>
                  <span className="min-w-0">
                    <span className="font-medium">{b.guestName}</span>
                    <span className="text-muted">{` · ${b.partySize} · ${b.tables.join(' + ') || (b.area === 'counter' ? 'Counter' : 'No table yet')}`}</span>
                  </span>
                  <span className="text-s-xs text-muted">{b.status === 'arrived' ? 'Arrived, waiting' : b.localTime < now ? 'Late' : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="allergies-title" className="space-y-2">
          <h2 id="allergies-title" className="flex items-center gap-2 text-s-lg font-semibold">
            <CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" className="text-error" />
            Allergies
          </h2>
          {allergies.length === 0 ? (
            <p className="text-muted">No allergies declared for today.</p>
          ) : (
            <ul aria-label="Allergies" className="tabular divide-y divide-rule border-y border-rule">
              {allergies.map((b) => (
                <li key={b.id} className="grid grid-cols-[3.5rem_1fr] gap-x-3 py-2">
                  <span className="font-medium">{b.localTime}</span>
                  <span>
                    <span className="font-medium">{b.guestName}</span>
                    <span className="text-muted">{` · ${b.tables.join(' + ') || (b.area === 'counter' ? 'Counter' : 'No table yet')}`}</span>
                    <span className="block font-medium text-error">{b.allergies.join(', ')}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

const stages = [
  { status: 'placed', title: 'New' },
  { status: 'accepted', title: 'Accepted' },
  { status: 'preparing', title: 'Preparing' },
  { status: 'ready', title: 'Ready' },
  { status: 'out-for-delivery', title: 'Out' },
]

function Orders({ date }: { date: string }) {
  const board = useKitchenOrders(date)
  const open = (board.data ?? []).filter(isOpen)
  const due = open.filter((t) => ['placed', 'accepted', 'preparing'].includes(t.status)).sort((a, b) => a.slotTime.localeCompare(b.slotTime))[0]

  return (
    <Panel title="Orders" link={{ to: '/staff/kitchen', label: 'Open the kitchen' }}>
      {board.isPending ? (
        <p className="text-muted">Loading orders…</p>
      ) : board.isError ? (
        <p role="alert">Orders could not be loaded. Refresh to try again.</p>
      ) : (
        <>
          <dl className="grid grid-cols-5 gap-px overflow-hidden rounded-sm border border-rule bg-rule">
            {stages.map((stage) => (
              <Figure key={stage.status} term={stage.title} value={String(open.filter((t) => t.status === stage.status).length)} />
            ))}
          </dl>
          <p className="tabular text-muted">{due ? `Next due ${due.slotTime}, ${due.reference}` : open.length === 0 ? 'No open orders.' : 'Everything is cooked; the rest is on its way out.'}</p>
        </>
      )}
    </Panel>
  )
}

function Catering({ today }: { today: string }) {
  const events = useCateringEvents()
  const all = events.data ?? []
  const weekEnd = addDays(today, 7)
  const upcoming = all
    .filter((e) => (e.status === 'confirmed' || e.status === 'balance-paid') && e.eventDate >= today && e.eventDate <= weekEnd)
    .sort((a, b) => `${a.eventDate}${a.startTime}`.localeCompare(`${b.eventDate}${b.startTime}`))

  return (
    <Panel title="Catering" link={{ to: '/staff/catering', label: 'Open catering' }}>
      {events.isPending ? (
        <p className="text-muted">Loading events…</p>
      ) : events.isError ? (
        <p role="alert">Catering could not be loaded. Refresh to try again.</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-rule bg-rule">
            <Figure term="To quote" value={String(all.filter((e) => e.status === 'enquiry').length)} />
            <Figure term="Balance overdue" value={String(all.filter((e) => e.balanceOverdue).length)} />
          </dl>
          <h3 id="catering-week-title" className="font-medium">
            Next 7 days
          </h3>
          {upcoming.length === 0 ? (
            <p className="text-muted">No events.</p>
          ) : (
            <ul aria-labelledby="catering-week-title" className="tabular divide-y divide-rule border-y border-rule">
              {upcoming.map((e) => (
                <li key={e.id} className="grid grid-cols-[6.5rem_1fr] gap-x-3 py-2">
                  <span className="font-medium">{formatDate(e.eventDate, 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                  <span>{`${e.guestName}, ${e.guests} guests`}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  )
}

function Panel({ title, link, children }: { title: string; link: { to: '/staff/floor' | '/staff/kitchen' | '/staff/catering'; label: string }; children: ReactNode }) {
  const id = `today-${title.toLowerCase()}`
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id={id} className="text-s-lg font-semibold">
          {title}
        </h2>
        <Link to={link.to} className="inline-flex items-center gap-1 text-s-xs font-medium underline-offset-2 hover:underline">
          {link.label}
          <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
        </Link>
      </div>
      {children}
    </section>
  )
}

function Figure({ term, value, note }: { term: string; value: string; note?: string }) {
  return (
    <div className="bg-paper px-3 py-2">
      <dt className="text-s-xs font-medium text-muted">{term}</dt>
      <dd className="tabular text-s-lg font-semibold">{value}</dd>
      {note && <dd className="text-s-xs text-muted">{note}</dd>}
    </div>
  )
}
