import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRight, CircleAlert, CircleCheck, Clock, UserCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { api } from '../../app/api'
import { addDays, formatDate } from '../../app/dates'
import { nowIn, todayIn } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { useStaffMember, type StaffRole } from '../auth'
import { useCateringEvents } from '../catering/cateringAdminApi'
import { counterSeats, floorQueries, useFloor } from '../floor/floorApi'
import { isOpen, kitchenStages, useKitchenOrders } from '../kitchen/kitchenApi'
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
    <div className="space-y-4">
      <div>
        {/* The landing screen's title takes the largest staff step, as the day's figures beneath it do. */}
        <h1 className="text-s-3xl font-semibold">Today</h1>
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
      {/* Two cards a row, each as tall as what it holds: the shorter one ends on its last line, never stretched to its neighbour's foot over a blank band. */}
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:[&>*:only-child]:col-span-2">
        {frontOfHouse && <ComingNext date={today} now={nowIn(timeZone)} />}
        <Allergies date={today} frontOfHouse={frontOfHouse} />
      </div>
      {can('Manager', 'Kitchen') && (
        // Catering with nothing in it folds to one line, and then both panels take the full width.
        <div className="grid gap-4 lg:grid-cols-2 lg:has-[[data-compact]]:grid-cols-1 lg:[&>*:only-child]:col-span-2">
          {can('Manager', 'Kitchen') && <Orders date={today} now={nowIn(timeZone)} />}
          {can('Manager') && <Catering today={today} />}
        </div>
      )}
    </div>
  )
}

/** A panel lifted a hair off the page: its edge draws it, the shadow only seats it. */
const card = 'rounded-sm border border-rule bg-raised shadow-card'

function Service({ date, frontOfHouse }: { date: string; frontOfHouse: boolean }) {
  const service = useService(date)
  const waitlist = useQuery({ ...waitlistQuery(date), enabled: frontOfHouse })
  // The 8-seat omakase counter serves dinner only (18:00 and 20:45), so lunch capacity counts only dining and tatami tables.
  const floor = useQuery({ ...floorQueries(date).day, enabled: frontOfHouse })
  const tables = floor.data?.resources ?? []
  const tableSeats = tables.length > 0 ? tables.reduce((sum, r) => sum + r.seats, 0) : null
  const dinnerSeats = tableSeats !== null ? tableSeats + counterSeats : null
  const of = (name: 'lunch' | 'dinner') => service.data?.services.find((s) => s.service === name) ?? { bookings: 0, covers: 0 }
  const waiting = (waitlist.data ?? []).filter((w) => w.status === 'waiting' || w.status === 'contacted')
  const seatable = waiting.filter((w) => w.canSeatNow).length

  return (
    <section aria-labelledby="today-service" className="space-y-2.5">
      <PanelHeading id="today-service" title="Service" link={frontOfHouse ? { to: '/staff/floor', label: 'Open the floor' } : undefined} />
      {service.isPending ? (
        <p className="text-muted">Loading the service…</p>
      ) : service.isError ? (
        <p role="alert">The service could not be loaded. Refresh to try again.</p>
      ) : (
        // The day's figures, and beside them from xl the shape of the day. Each card is filled to its foot, so none stands hollow beside the chart.
        <div className={frontOfHouse ? 'grid gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : undefined}>
          <dl className={`grid gap-3 ${frontOfHouse ? 'sm:grid-cols-3' : 'grid-cols-2'}`}>
            <ServiceFigure term="Lunch" covers={of('lunch').covers} bookings={of('lunch').bookings} seats={tableSeats} />
            <ServiceFigure term="Dinner" covers={of('dinner').covers} bookings={of('dinner').bookings} seats={dinnerSeats} />
            {frontOfHouse && (
              <div className={`flex min-w-0 flex-col px-4 py-3 ${card}`}>
                <dt className="text-s-xs font-medium text-muted">Waitlist</dt>
                <dd className="tabular">
                  <span className="text-s-3xl font-semibold">{waiting.length}</span> <span className="font-medium text-muted">waiting</span>
                </dd>
                {/* Whether anyone can be seated is a state, said in a pill with its dot, not a measure. */}
                <dd className="tabular mt-auto pt-3 text-s-xs">
                  {seatable > 0 ? (
                    <span className={`${chip} border-success bg-success-soft`}>
                      <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
                      {`${seatable} can be seated now`}
                    </span>
                  ) : (
                    <span className="text-muted">{waiting.length === 0 ? 'Nobody is waiting' : 'No space yet'}</span>
                  )}
                </dd>
              </div>
            )}
          </dl>
          {frontOfHouse && <Pacing date={date} />}
        </div>
      )}
    </section>
  )
}

/** A service in figures: its covers, its bookings and, where the floor plan is known, how much of the house that fills. */
function ServiceFigure({ term, covers, bookings, seats }: { term: string; covers: number; bookings: number; seats: number | null }) {
  return (
    <div className={`flex min-w-0 flex-col px-4 py-3 ${card}`}>
      <dt className="text-s-xs font-medium text-muted">{term}</dt>
      <dd className="tabular">
        <span className="text-s-3xl font-semibold">{covers}</span> <span className="font-medium text-muted">{covers === 1 ? 'cover' : 'covers'}</span>
      </dd>
      <dd className="tabular text-s-xs text-muted">{plural(bookings, 'booking', 'bookings')}</dd>
      {seats !== null && (
        <dd className="tabular mt-auto pt-3 text-s-xs">
          {/* The house as a track with its own edge (the field edge, 3.9:1 or more on the card), so the empty part is seen as room left, not as nothing. */}
          <span aria-hidden="true" data-capacity-track className="block h-2 overflow-hidden rounded-full border border-field-edge">
            <span style={{ width: `${Math.min(100, Math.round((covers / seats) * 100))}%` }} className="block h-full bg-ink" />
          </span>
          <span className="mt-1.5 block">
            <span className="font-medium">{`${covers} / ${seats}`}</span> <span className="text-muted">seats</span>
          </span>
        </dd>
      )}
    </div>
  )
}

/** The waitlist query the floor uses, so both screens share one cache entry. */
const waitlistQuery = (date: string) => ({
  queryKey: ['staff', 'floor', date, 'waitlist'],
  queryFn: () => api<{ id: string; status: string; canSeatNow: boolean }[]>(`/api/staff/waitlist?date=${date}`),
})

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const timeOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** Dinner starts at 16:00, as the API's own split of the day has it. */
const dinnerFrom = 16 * 60
const slot = 30

/**
 * The shape of the day: covers by the half hour they are booked for, so the rush is seen before it
 * arrives. Every half hour of a service has its place on the axis, booked or not, so the columns
 * are evenly timed and a quiet half hour shows as a gap. One series, so one ink and no legend; a
 * column carries its figure, and the list reads as "18:00, 4 covers" to a screen reader. The two
 * services stand apart: a dashed rule in the break between them, and each run named beneath its own
 * span of the axis, which says when the service's first and last arrivals are.
 */
function Pacing({ date }: { date: string }) {
  const { day } = useFloor(date)
  if (!day.data) return null
  const bySlot = new Map<number, number>()
  for (const b of day.data.bookings) {
    if (b.status === 'cancelled' || b.status === 'no-show') continue
    const at = Math.floor(minutesOf(b.localTime) / slot) * slot
    bySlot.set(at, (bySlot.get(at) ?? 0) + b.partySize)
  }
  if (bySlot.size === 0) return null
  // A run of half hours for each service that has bookings, from its first to its last.
  const runs = [[...bySlot.keys()].filter((at) => at < dinnerFrom), [...bySlot.keys()].filter((at) => at >= dinnerFrom)]
    .filter((booked) => booked.length > 0)
    .map((booked) => Array.from({ length: (Math.max(...booked) - Math.min(...booked)) / slot + 1 }, (_, index) => Math.min(...booked) + index * slot))
  const slots = runs.flat()
  const peak = Math.max(...bySlot.values())
  // Every half hour that reaches the peak is named: two services often tie (18:00 and 19:00).
  const peakAt = slots.filter((at) => bySlot.get(at) === peak)
  const peakTimes = `${peakAt.slice(0, 3).map(timeOf).join(', ')}${peakAt.length > 3 ? ` +${peakAt.length - 3}` : ''}`
  // Every half hour is named while there is room. A long day names each service's first and last
  // half hour (20:30, so the last arrivals are never an unnamed column) and the hours between; an
  // hour beside one of those gives way to it, so no two labels touch. Every column keeps its tick,
  // the same 6px in `muted` whether it is named or not, so the half hours between two names can be
  // counted; and every label is set alike (ink, medium weight): 19:00 reads as 18:00 and 20:30 do.
  const everyLabel = slots.length <= 8
  const starts = new Map(runs.map((run) => [run[0], run]))
  const edges = new Set(runs.flatMap((run) => [run[0], run[run.length - 1]]))
  const named = (at: number) => everyLabel || edges.has(at) || (at % 60 === 0 && !edges.has(at - slot) && !edges.has(at + slot))

  return (
    <div className={`${card} flex flex-col px-4 pt-3 pb-2`}>
      <div className="flex items-baseline justify-between gap-4">
        <h3 id="today-pacing" className="font-medium">
          Covers by arrival time
        </h3>
        <p className="tabular text-s-xs text-muted">{`Peak ${peakTimes} · ${plural(peak, 'cover', 'covers')}`}</p>
      </div>
      <ol aria-labelledby="today-pacing" className="tabular mt-auto flex h-16 shrink-0 items-stretch gap-1 border-b border-field-edge">
        {slots.map((at, index) => {
          const covers = bySlot.get(at) ?? 0
          // The break between lunch and dinner: the two runs stand apart, a dashed rule between them.
          const afterBreak = index > 0 && at - slots[index - 1] > slot
          const run = starts.get(at)
          return (
            <li key={at} title={`${timeOf(at)} · ${plural(covers, 'cover', 'covers')}`} className={`relative flex min-w-0 flex-1 flex-col justify-end ${afterBreak ? 'ml-5' : ''}`}>
              <span className="sr-only">{`${timeOf(at)}, ${plural(covers, 'cover', 'covers')}`}</span>
              {/* Midway in the break (the 1.25rem margin and the 0.25rem gap), from the chart's head to the foot of the service names. */}
              {afterBreak && <span aria-hidden="true" data-service-break className="absolute top-0 -left-3 h-[calc(100%+2.85rem)] border-l border-dashed border-muted" />}
              {/* The service's name under its own columns: as wide as the run, the gaps between its columns included. */}
              {run && (
                <span
                  aria-hidden="true"
                  data-service-name
                  style={{ width: `calc(${run.length} * 100% + ${(run.length - 1) * 0.25}rem)` }}
                  className="absolute top-full left-0 mt-6 border-t border-rule pt-0.5 text-center text-s-xs font-medium whitespace-nowrap"
                >
                  {at < dinnerFrom ? 'Lunch' : 'Dinner'}
                </span>
              )}
              {covers > 0 ? (
                <>
                  <span aria-hidden="true" className={`mb-0.5 text-center text-s-xs ${covers === peak ? 'font-semibold' : 'text-muted'}`}>
                    {covers}
                  </span>
                  {/* In rem, not a share of the column: the tallest column and its figure always fit the chart's 4rem. */}
                  <span aria-hidden="true" style={{ height: `${Math.max(0.25, (covers / peak) * 2.35)}rem` }} className="mx-auto block w-full max-w-9 shrink-0 rounded-t-sm bg-ink" />
                </>
              ) : (
                // A quiet half hour says so on the baseline, so a gap never reads as a missing column.
                <span aria-hidden="true" className="mb-1 text-center text-s-xs font-medium text-muted">
                  0
                </span>
              )}
              <span aria-hidden="true" data-slot-tick className="absolute top-full left-1/2 h-1.5 w-px bg-muted" />
              {named(at) && (
                <span aria-hidden="true" data-time-label className="absolute top-full left-1/2 mt-1.5 -translate-x-1/2 text-s-xs font-medium whitespace-nowrap">
                  {timeOf(at)}
                </span>
              )}
            </li>
          )
        })}
      </ol>
      {/* Room for the ticks, the time labels and the service names hung beneath the baseline. */}
      <div aria-hidden="true" className="h-11 shrink-0" />
    </div>
  )
}

function ComingNext({ date, now }: { date: string; now: string }) {
  const { day } = useFloor(date)
  const comingNext = (day.data?.bookings ?? []).filter((b) => b.status === 'confirmed' || b.status === 'arrived').sort((a, b) => a.localTime.localeCompare(b.localTime))

  return (
    <section aria-labelledby="coming-next-title" className={card}>
      <h2 id="coming-next-title" className="border-b border-rule px-4 py-3 text-s-lg font-semibold">
        Coming next
      </h2>
      {day.isPending ? (
        <p className="px-4 py-3 text-muted">Loading bookings…</p>
      ) : day.isError ? (
        <p role="alert" className="px-4 py-3">
          Bookings could not be loaded. Refresh to try again.
        </p>
      ) : comingNext.length === 0 ? (
        <AllClear>Nobody else is booked in today.</AllClear>
      ) : (
        <ul aria-label="Coming next" className="tabular divide-y divide-rule">
          {comingNext.slice(0, 8).map((b) => (
            <li key={b.id} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-x-3 px-4 py-2">
              <span className="text-s-lg font-semibold">{b.localTime}</span>
              <span className="min-w-0">
                <span className="font-medium">{b.guestName}</span>
                <span className="text-muted">{` · ${b.partySize} · ${placeOf(b)}`}</span>
              </span>
              {/* Late says so as the floor does, with the clock, not in passing grey. Arrived is amber, the house's colour for waiting: red is kept for what has gone wrong (late, an allergy, a no-show). */}
              {b.status === 'arrived' ? (
                <span data-state="arrived" className={`${chip} border-warning bg-warning-soft`}>
                  <UserCheck size={14} strokeWidth={1.5} aria-hidden="true" className="text-warning" />
                  Arrived, waiting
                </span>
              ) : b.localTime < now ? (
                <span data-state="late" className={`${chip} border-error bg-error-soft`}>
                  <Clock size={14} strokeWidth={1.5} aria-hidden="true" className="text-error" />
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

/** A state said in words inside a tinted pill: the tint and the icon repeat it, never replace it. */
const chip = 'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-s-xs font-medium whitespace-nowrap'

function Allergies({ date, frontOfHouse }: { date: string; frontOfHouse: boolean }) {
  const service = useService(date)
  const notes = service.data?.allergies ?? []
  // What a party eats or leaves out, where no allergy is declared: from the bookings the front of house may see.
  const floor = useQuery({ ...floorQueries(date).day, enabled: frontOfHouse })
  const dietary = (floor.data?.bookings ?? [])
    .filter((b) => b.dietaryNotes && b.allergies.length === 0 && ['pending-payment', 'confirmed', 'arrived', 'seated'].includes(b.status))
    .sort((a, b) => a.localTime.localeCompare(b.localTime))
  return (
    // The one alert on the page: an error-coloured edge down its left, so it is found before it is read.
    <section aria-labelledby="allergies-title" className={`${card} ${notes.length > 0 ? 'border-l-4 border-l-error' : ''}`}>
      <h2 id="allergies-title" className="flex items-center gap-2 border-b border-rule px-4 py-3 text-s-lg font-semibold">
        <CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" className="text-error" />
        Allergies
      </h2>
      {service.isPending ? null : notes.length === 0 ? (
        <AllClear>No allergies declared for today.</AllClear>
      ) : (
        <ul aria-label="Allergies" className="tabular divide-y divide-rule">
          {notes.map((n, i) => (
            <li key={`${n.localTime}-${i}`} className="grid grid-cols-[3.5rem_1fr] gap-x-3 px-4 py-2">
              <span className="text-s-lg font-semibold">{n.localTime}</span>
              <span>
                <span className="inline-block rounded-sm border border-ink px-1.5 font-semibold">{placeOf(n)}</span>
                <span className="text-muted">{` · ${plural(n.partySize, 'guest', 'guests')}`}</span>
                <span className="mt-1.5 flex flex-wrap gap-1">
                  {n.allergies.map((allergy, index) => (
                    <span key={allergy} className="contents">
                      {index > 0 && <span className="sr-only">, </span>}
                      <span className="rounded-full border border-error bg-error-soft px-2 py-0.5 font-semibold">{allergy}</span>
                    </span>
                  ))}
                </span>
                {n.dietaryNotes && <span className="mt-1 block text-s-xs text-muted">{n.dietaryNotes}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {dietary.length > 0 && (
        // Not an alert, so no error colour: the same time and table, then the note in the party's own words.
        <div className="border-t border-rule">
          <h3 id="dietary-title" className="px-4 pt-2.5 text-s-xs font-medium text-muted">
            Dietary notes
          </h3>
          <ul aria-labelledby="dietary-title" className="tabular divide-y divide-rule">
            {dietary.map((b) => (
              <li key={b.id} className="grid grid-cols-[3.5rem_1fr] items-baseline gap-x-3 px-4 py-2">
                <span className="font-semibold">{b.localTime}</span>
                <span>
                  <span className="inline-block rounded-sm border border-field-edge bg-surface px-1.5 font-medium">{placeOf(b)}</span>
                  <span className="text-muted">{` · ${plural(b.partySize, 'guest', 'guests')} · `}</span>
                  {b.dietaryNotes}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/** The kitchen's own stages and colours, in the order a ticket moves, so the bar here reads as the board does. */
const stages = kitchenStages.map((stage) => ({ status: stage.status, title: stage.short, tone: stage.accent }))

function Orders({ date, now }: { date: string; now: string }) {
  const board = useKitchenOrders(date)
  const open = (board.data ?? []).filter(isOpen)
  const due = open.filter((t) => ['placed', 'accepted', 'preparing'].includes(t.status)).sort((a, b) => a.slotTime.localeCompare(b.slotTime))[0]
  const countAt = (status: string) => open.filter((t) => t.status === status).length

  return (
    <Panel title="Orders" link={{ to: '/staff/kitchen', label: 'Open the kitchen' }}>
      {board.isPending ? (
        <p className="text-muted">Loading orders…</p>
      ) : board.isError ? (
        <p role="alert">Orders could not be loaded. Refresh to try again.</p>
      ) : (
        <>
          {/* Five stage columns aligned 1:1 with the Kitchen Screen order, each carrying its own share meter beneath its label and count. */}
          <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
            {stages.map((stage) => {
              const count = countAt(stage.status)
              const share = open.length > 0 ? Math.round((count / open.length) * 100) : 0
              return (
                <div
                  key={stage.status}
                  className="relative min-w-0 overflow-hidden rounded-sm border border-rule bg-surface/50 px-2.5 pt-2.5 pb-2"
                >
                  <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${stage.tone}`} />
                  <dt className="flex items-center gap-1.5 truncate text-s-xs font-medium text-muted">
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-sm ${stage.tone}`} />
                    {stage.title}
                  </dt>
                  <dd className="tabular mt-0.5 text-s-2xl leading-tight font-semibold">{count}</dd>
                  <span
                    aria-hidden="true"
                    className="mt-1.5 block h-1.5 overflow-hidden rounded-full border border-field-edge bg-raised"
                  >
                    {count > 0 && <span style={{ width: `${share}%` }} className={`block h-full ${stage.tone}`} />}
                  </span>
                </div>
              )
            })}
          </dl>
          {due && due.slotTime < now ? (
            // Past its time: said as the kitchen says it, with the clock, not in passing grey.
            <p className="tabular flex items-center gap-1.5 rounded-sm border border-error bg-error-soft px-2.5 py-1.5 font-medium">
              <Clock size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-error" />
              {`Next due ${due.slotTime}, ${due.reference} · Late ${lateness(minutesFrom(due.slotTime, now))}`}
            </p>
          ) : due ? (
            <p className="tabular text-muted">{`Next due ${due.slotTime}, ${due.reference}`}</p>
          ) : (
            <Quiet>{open.length === 0 ? 'No open orders.' : 'Everything is cooked; the rest is on its way out.'}</Quiet>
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

  const toQuote = all.filter((e) => e.status === 'enquiry').length
  const overdue = all.filter((e) => e.balanceOverdue).length

  // Nothing to quote, nothing overdue and nothing this week: one line says so, instead of a card of noughts.
  if (events.isSuccess && toQuote === 0 && overdue === 0 && upcoming.length === 0) {
    return (
      <section aria-labelledby="today-catering" data-compact className={`${card} flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3`}>
        <h2 id="today-catering" className="text-s-lg font-semibold">
          Catering
        </h2>
        <p className="mr-auto flex items-center gap-1.5 text-muted">
          <CircleCheck size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-success" />
          Nothing to quote, no balance overdue and no events in the next 7 days.
        </p>
        <PanelLink to="/staff/catering" label="Open catering" />
      </section>
    )
  }

  return (
    <Panel title="Catering" link={{ to: '/staff/catering', label: 'Open catering' }}>
      {events.isPending ? (
        <p className="text-muted">Loading events…</p>
      ) : events.isError ? (
        <p role="alert">Catering could not be loaded. Refresh to try again.</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-3">
            <Figure term="To quote" value={toQuote} />
            <Figure term="Balance overdue" value={overdue} />
          </dl>
          <div>
            <h3 id="catering-week-title" className="font-medium">
              Next 7 days
            </h3>
            {upcoming.length === 0 ? (
              <Quiet>No events.</Quiet>
            ) : (
              <ul aria-labelledby="catering-week-title" className="tabular mt-1 divide-y divide-rule border-t border-rule">
                {upcoming.map((e) => (
                  <li key={e.id} className="grid grid-cols-[6.5rem_1fr] gap-x-3 py-2">
                    <span className="font-medium">{formatDate(e.eventDate, 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                    <span>{`${e.guestName}, ${e.guests} guests`}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </Panel>
  )
}

type PanelLink = { to: '/staff/floor' | '/staff/kitchen' | '/staff/catering'; label: string }

function PanelLink({ to, label }: PanelLink) {
  return (
    <Link to={to} className="group inline-flex items-center gap-1 text-s-xs font-medium underline-offset-2 hover:underline">
      {label}
      <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" className="transition-transform duration-150 ease-[var(--ease-out)] group-hover:translate-x-0.5" />
    </Link>
  )
}

function PanelHeading({ id, title, link, className = '' }: { id: string; title: string; link?: PanelLink; className?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${className}`}>
      <h2 id={id} className="text-s-lg font-semibold">
        {title}
      </h2>
      {link && <PanelLink {...link} />}
    </div>
  )
}

function Panel({ title, link, children }: { title: string; link?: PanelLink; children: ReactNode }) {
  const id = `today-${title.toLowerCase()}`
  return (
    <section aria-labelledby={id} className={card}>
      <PanelHeading id={id} title={title} link={link} className="border-b border-rule px-4 py-2.5" />
      <div className="space-y-2.5 px-4 py-3">{children}</div>
    </section>
  )
}

/** Nothing to do here: said once, quietly, with a tick, in the room an empty list would have left blank. */
function AllClear({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 px-4 py-3 text-muted">
      <CircleCheck size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-success" />
      <span>
        <span className="font-medium text-ink">All clear.</span> {children}
      </span>
    </p>
  )
}

/** The same, inside a panel that still has figures above it. */
function Quiet({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 text-muted">
      <CircleCheck size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-success" />
      {children}
    </p>
  )
}

/** A figure with its label, in a row inside a panel, optionally keyed to a swatch of the bar above it. */
function Figure({ term, value, swatch }: { term: string; value: number; swatch?: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 truncate text-s-xs font-medium text-muted">
        {swatch && <span aria-hidden="true" className={`size-2 shrink-0 rounded-sm ${swatch}`} />}
        {term}
      </dt>
      <dd className="tabular text-s-2xl font-semibold">{value}</dd>
    </div>
  )
}
