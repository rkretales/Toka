import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRight, CircleAlert, Clock } from 'lucide-react'
import type { ReactNode } from 'react'
import { api } from '../../app/api'
import { addDays, formatDate } from '../../app/dates'
import { nowIn, todayIn } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { useStaffMember, type StaffRole } from '../auth'
import { useCateringEvents } from '../catering/cateringAdminApi'
import { useFloor } from '../floor/floorApi'
import { isOpen, useKitchenOrders } from '../kitchen/kitchenApi'
import { lateness, minutesFrom } from '../ui/lateness'

type ServiceDay = {
  date: string
  services: { service: 'lunch' | 'dinner'; bookings: number; covers: number }[]
  allergies: { localTime: string; partySize: number; tables: string[]; area: string; allergies: string[]; dietaryNotes: string }[]
}

/** The day's covers and allergies, for every Role; refreshed with the floor. */
const useService = (date: string) => useQuery({ queryKey: ['staff', 'floor', date, 'service'], queryFn: () => api<ServiceDay>(`/api/staff/service?date=${date}`) })

const plural = (count: number, one: string, other: string) => `${count} ${count === 1 ? one : other}`

const placeOf = (b: { tables: string[]; area: string }) => b.tables.join(' + ') || (b.area === 'counter' ? 'Counter' : 'No table yet')

/**
 * Where a shift starts: the day in figures and the few things that need someone, each with the
 * screen that deals with it. Every Role sees the covers and the allergies; the rest only where it
 * may open the screen behind it.
 */
export function TodayPage() {
  const role = useStaffMember().data?.role
  const restaurant = useRestaurant()
  if (!role || !restaurant.data) return <p className="text-muted">Loading the day…</p>

  const { timeZone } = restaurant.data
  const today = todayIn(timeZone)
  const can = (...roles: StaffRole[]) => roles.includes(role)
  const frontOfHouse = can('Manager', 'Host')

  return (
    <div className="max-w-6xl space-y-8">
      <div>
        <h1 className="text-s-xl font-semibold">Today</h1>
        {restaurant.data.scenarios && (
          <p className="text-s-xs text-muted">
            Demo: today&apos;s service is test data, written for every day including closed ones.{' '}
            <Link to="/staff/testing" className="underline underline-offset-2">
              About the test data
            </Link>
          </p>
        )}
      </div>
      <Service date={today} frontOfHouse={frontOfHouse} />
      <div className="grid gap-8 lg:grid-cols-2 lg:[&>*:only-child]:col-span-2">
        {frontOfHouse && <ComingNext date={today} now={nowIn(timeZone)} />}
        <Allergies date={today} />
      </div>
      {can('Manager', 'Kitchen') && (
        <div className="grid gap-8 lg:grid-cols-2 lg:[&>*:only-child]:col-span-2">
          {can('Manager', 'Kitchen') && <Orders date={today} now={nowIn(timeZone)} />}
          {can('Manager') && <Catering today={today} />}
        </div>
      )}
    </div>
  )
}

function Service({ date, frontOfHouse }: { date: string; frontOfHouse: boolean }) {
  const service = useService(date)
  const waitlist = useQuery({ ...waitlistQuery(date), enabled: frontOfHouse })
  const of = (name: 'lunch' | 'dinner') => service.data?.services.find((s) => s.service === name) ?? { bookings: 0, covers: 0 }
  const waiting = (waitlist.data ?? []).filter((w) => w.status === 'waiting' || w.status === 'contacted')

  return (
    <Panel title="Service" link={frontOfHouse ? { to: '/staff/floor', label: 'Open the floor' } : undefined}>
      {service.isPending ? (
        <p className="text-muted">Loading the service…</p>
      ) : service.isError ? (
        <p role="alert">The service could not be loaded. Refresh to try again.</p>
      ) : (
        <dl className={`grid gap-px overflow-hidden rounded-sm border border-rule bg-rule ${frontOfHouse ? 'sm:grid-cols-3' : 'grid-cols-2'}`}>
          <Figure term="Lunch" value={plural(of('lunch').covers, 'cover', 'covers')} note={plural(of('lunch').bookings, 'booking', 'bookings')} />
          <Figure term="Dinner" value={plural(of('dinner').covers, 'cover', 'covers')} note={plural(of('dinner').bookings, 'booking', 'bookings')} />
          {frontOfHouse && <Figure term="Waitlist" value={`${waiting.length} waiting`} note={`${waiting.filter((w) => w.canSeatNow).length} can be seated now`} />}
        </dl>
      )}
    </Panel>
  )
}

/** The waitlist query the floor uses, so both screens share one cache entry. */
const waitlistQuery = (date: string) => ({
  queryKey: ['staff', 'floor', date, 'waitlist'],
  queryFn: () => api<{ id: string; status: string; canSeatNow: boolean }[]>(`/api/staff/waitlist?date=${date}`),
})

function ComingNext({ date, now }: { date: string; now: string }) {
  const { day } = useFloor(date)
  const comingNext = (day.data?.bookings ?? []).filter((b) => b.status === 'confirmed' || b.status === 'arrived').sort((a, b) => a.localTime.localeCompare(b.localTime))

  return (
    <section aria-labelledby="coming-next-title" className="space-y-2">
      <h2 id="coming-next-title" className="text-s-lg font-semibold">
        Coming next
      </h2>
      {day.isPending ? (
        <p className="text-muted">Loading bookings…</p>
      ) : day.isError ? (
        <p role="alert">Bookings could not be loaded. Refresh to try again.</p>
      ) : comingNext.length === 0 ? (
        <p className="text-muted">Nobody else is booked in today.</p>
      ) : (
        <ul aria-label="Coming next" className="tabular divide-y divide-rule border-y border-rule">
          {comingNext.slice(0, 8).map((b) => (
            <li key={b.id} className="grid grid-cols-[3.5rem_1fr_auto] items-baseline gap-x-3 py-2">
              <span className="font-medium">{b.localTime}</span>
              <span className="min-w-0">
                <span className="font-medium">{b.guestName}</span>
                <span className="text-muted">{` · ${b.partySize} · ${placeOf(b)}`}</span>
              </span>
              {/* Late says so as the floor does, with the clock, not in passing grey. */}
              {b.status === 'arrived' ? (
                <span className="text-s-xs text-muted">Arrived, waiting</span>
              ) : b.localTime < now ? (
                <span className="flex items-center gap-1 text-s-xs font-medium">
                  <Clock size={14} strokeWidth={1.5} aria-hidden="true" />
                  Late {lateness(minutesFrom(b.localTime, now))}
                </span>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Allergies({ date }: { date: string }) {
  const service = useService(date)
  const notes = service.data?.allergies ?? []
  return (
    <section aria-labelledby="allergies-title" className="space-y-2">
      <h2 id="allergies-title" className="flex items-center gap-2 text-s-lg font-semibold">
        <CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" className="text-error" />
        Allergies
      </h2>
      {service.isPending ? null : notes.length === 0 ? (
        <p className="text-muted">No allergies declared for today.</p>
      ) : (
        <ul aria-label="Allergies" className="tabular divide-y divide-rule border-y border-rule">
          {notes.map((n, i) => (
            <li key={`${n.localTime}-${i}`} className="grid grid-cols-[3.5rem_1fr] gap-x-3 py-2">
              <span className="font-medium">{n.localTime}</span>
              <span>
                <span className="font-medium">{placeOf(n)}</span>
                <span className="text-muted">{` · ${plural(n.partySize, 'guest', 'guests')}`}</span>
                <span className="block font-medium text-error">{n.allergies.join(', ')}</span>
                {n.dietaryNotes && <span className="block text-s-xs text-muted">{n.dietaryNotes}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const stages = [
  { status: 'placed', title: 'New' },
  { status: 'accepted', title: 'Accepted' },
  { status: 'preparing', title: 'Preparing' },
  { status: 'ready', title: 'Ready' },
  { status: 'out-for-delivery', title: 'Out' },
]

function Orders({ date, now }: { date: string; now: string }) {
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
          {/* Two across on a phone with the fifth spanning the row, so no empty cell shows the rule colour. */}
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-rule bg-rule sm:grid-cols-5 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
            {stages.map((stage) => (
              <Figure key={stage.status} term={stage.title} value={String(open.filter((t) => t.status === stage.status).length)} />
            ))}
          </dl>
          {due && due.slotTime < now ? (
            // Past its time: said as the kitchen says it, with the clock, not in passing grey.
            <p className="tabular flex items-center gap-1 font-medium">
              <Clock size={14} strokeWidth={1.5} aria-hidden="true" />
              {`Next due ${due.slotTime}, ${due.reference} · Late ${lateness(minutesFrom(due.slotTime, now))}`}
            </p>
          ) : (
            <p className="tabular text-muted">{due ? `Next due ${due.slotTime}, ${due.reference}` : open.length === 0 ? 'No open orders.' : 'Everything is cooked; the rest is on its way out.'}</p>
          )}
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

function Panel({ title, link, children }: { title: string; link?: { to: '/staff/floor' | '/staff/kitchen' | '/staff/catering'; label: string }; children: ReactNode }) {
  const id = `today-${title.toLowerCase()}`
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id={id} className="text-s-lg font-semibold">
          {title}
        </h2>
        {link && (
          <Link to={link.to} className="inline-flex items-center gap-1 text-s-xs font-medium underline-offset-2 hover:underline">
            {link.label}
            <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

function Figure({ term, value, note }: { term: string; value: string; note?: string }) {
  return (
    <div className="min-w-0 bg-paper px-3 py-2">
      <dt className="truncate text-s-xs font-medium text-muted">{term}</dt>
      <dd className="tabular text-s-lg font-semibold">{value}</dd>
      {note && <dd className="text-s-xs text-muted">{note}</dd>}
    </div>
  )
}
