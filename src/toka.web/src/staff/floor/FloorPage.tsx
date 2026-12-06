import { Armchair, CalendarCheck, Check, CircleAlert, CircleCheck, Clock, Hourglass, Phone, UserCheck, UserX, type LucideIcon } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { formatMoney, nowIn, todayIn } from '../../app/format'
import { BillForm } from './BillForm'
import { FloorPlan } from './FloorPlan'
import { PhoneBookingForm } from './PhoneBookingForm'
import { Sheet } from './Sheet'
import { counterSeats, counterSittings, counterStoolTones, statusLabel, useFloor, useSetStatus, useWaitlistStatus, useWalkIn, type FloorBooking, type FloorStatus, type FloorTone, type WaitlistEntry } from './floorApi'
import { staffProblem } from '../ui/problems'
import { useOpenDays, useRestaurant } from '../../guest/booking/bookingApi'
import { ActionAlert } from '../ui/ActionAlert'
import { DateInput, FormAlert } from '../ui/fields'
import { lateness } from '../ui/lateness'

/**
 * The likely next step first, in the firmest outline; the others are the same button, quieter.
 * Taking a party to its table is "Seat", the verb: "Seated" is the status pill beside it, and the
 * two must never read as the same thing. A party already arrived has Seat as its only step, and
 * the host's most pressing one, so there it is the filled `action` key rather than an outline.
 */
const actionsFor: Record<string, { status: FloorStatus; label: string }[]> = {
  confirmed: [
    { status: 'arrived', label: 'Arrived' },
    { status: 'seated', label: 'Seat' },
    { status: 'no-show', label: 'No-show' },
  ],
  arrived: [{ status: 'seated', label: 'Seat' }],
}

/** The floor shows the whole day, or one service of it. Dinner starts at 16:00, as the API's own split has it. */
type ServiceFilter = 'all' | 'lunch' | 'dinner'
const services: { value: ServiceFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
]
const dinnerFrom = '16:00'
const inService = (b: FloorBooking, service: ServiceFilter) => service === 'all' || (b.localTime < dinnerFrom ? 'lunch' : 'dinner') === service

/** One button for every row action: the same height, padding, corner and type; the weight of its edge ranks it (only an arrived party's Seat is filled). */
const rowButton = 'h-9 rounded-sm border px-2.5 text-s-xs font-medium whitespace-nowrap transition-colors duration-150 ease-[var(--ease-out)]'
const rowAction = {
  // The next step: an ink edge, and one width for every row, so the column of buttons reads as a column.
  primary: `${rowButton} min-w-20 border-ink bg-raised hover:bg-surface`,
  // Seat for a party arrived and waiting: the one step left, filled (a square key, never the round Seated pill).
  urgent: 'h-9 min-w-20 rounded-sm border border-action-edge bg-action px-2.5 text-s-xs font-semibold whitespace-nowrap text-action-fg transition-opacity duration-150 ease-[var(--ease-out)] hover:opacity-90',
  // Another step that may be taken instead: the field edge (3.7:1 or more, so the button is seen to be one) that firms to ink under the pointer.
  secondary: `${rowButton} border-field-edge bg-raised hover:border-ink`,
  // The step that gives a table away (No-show, Remove): outlined and lettered in error, with extra separation from Seat.
  destructive: `${rowButton} ml-1 border-error bg-raised text-error hover:bg-error-soft hover:text-ink`,
}

/** A bookings cell: padded as a table cell from sm up, a plain item of the stacked row on a phone. */
const bookingCell = 'py-2.5 pr-3 max-sm:py-0 max-sm:pr-0 sm:first:pl-4'
const headingCell = 'py-2 pr-3 font-medium first:pl-4'

/**
 * A state said in words inside a tinted pill, with its icon: the tint repeats the word, never replaces it.
 * A state with no colour of its own (confirmed, completed, cancelled) is the neutral pill: `surface`
 * inside `field-edge` (>= 3.7:1), so every pill holds a crisp boundary; completed and cancelled step
 * their text back to `muted`.
 */
const pill = 'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-s-xs font-medium whitespace-nowrap'
const statusLook: Record<FloorStatus, { icon: LucideIcon; tone: string }> = {
  'pending-payment': { icon: Hourglass, tone: 'border-warning bg-warning-soft' },
  confirmed: { icon: CalendarCheck, tone: 'border-field-edge bg-surface' },
  // Amber, the house's colour for waiting; red is kept for what has gone wrong (late, an allergy, a no-show).
  arrived: { icon: UserCheck, tone: 'border-warning bg-warning-soft' },
  seated: { icon: Armchair, tone: 'border-ink bg-ink text-paper' },
  completed: { icon: Check, tone: 'border-field-edge bg-surface text-muted' },
  cancelled: { icon: UserX, tone: 'border-field-edge bg-surface text-muted' },
  'no-show': { icon: UserX, tone: 'border-error bg-error-soft' },
}

const counterSeatBox: Record<FloorTone, string> = {
  seated: 'border-ink bg-ink',
  arrived: 'border-warning bg-warning-soft',
  late: 'border-dashed border-error bg-error-soft',
  next: 'border-dashed border-ink bg-surface',
  free: 'border-field-edge',
}

/** A panel lifted a hair off the page: its edge draws it, the shadow only seats it. */
const card = 'rounded-sm border border-rule bg-raised shadow-card'
const areaName: Record<string, string> = { 'dining-room': 'Dining room', counter: 'Counter', 'tatami-room': 'Tatami room' }

/** A walk-in who gave no name is recorded as "Walk-in" (R26). */
const isUnnamedWalkIn = (b: FloorBooking) => b.isWalkIn && b.guestName.trim().toLowerCase() === 'walk-in'

/** The host stand: who is coming, where they sit, what is happening on each table. */
export function FloorPage({ date, onDateChange }: { date: string; onDateChange: (date: string) => void }) {
  const { day, waitlist } = useFloor(date)
  // On today's floor, a booking still to arrive after its time says by how much (as Today marks it Late).
  const timeZone = useRestaurant().data?.timeZone
  const now = timeZone && date === todayIn(timeZone) ? nowIn(timeZone) : null
  const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
  const lateBy = (b: FloorBooking) => (now && (b.status === 'confirmed' || b.status === 'pending-payment') && b.localTime < now ? minutesOf(now) - minutesOf(b.localTime) : 0)
  const setStatus = useSetStatus()
  const [billFor, setBillFor] = useState<FloorBooking | null>(null)
  const [sheet, setSheet] = useState<'phone' | 'walk-in' | 'waitlist' | null>(null)
  const [notice, setNotice] = useState('')
  const [service, setService] = useState<ServiceFilter>('all')
  const [fromWaitlist, setFromWaitlist] = useState<WaitlistEntry | null>(null)
  const markWaitlist = useWaitlistStatus()
  // Whether the dining room serves that day: on a closed day nobody waiting can be seated, and the sheet says why.
  const days = useOpenDays('dining-room')
  // A sheet that finishes its task closes; focus goes to the line that says what was done, since the
  // button that opened it may itself have been in a sheet that is gone (Waitlist → Book).
  // The browser puts focus back when a sheet closes; once it has, focus moves on to the notice.
  const focusNotice = useRef(false)
  const afterSheet = () => {
    if (!focusNotice.current) return
    focusNotice.current = false
    document.getElementById('floor-notice')?.focus()
  }
  const done = (message: string) => {
    setNotice(message)
    focusNotice.current = true
    setSheet(null)
  }
  // Booked from the waitlist, but taking them off it failed: the host must know they are still listed.
  const [waitlistName, setWaitlistName] = useState('')

  if (day.isPending) return <p className="text-muted">Loading the floor…</p>
  if (day.isError) return <p role="alert">The floor could not be loaded. Refresh to try again.</p>

  const dayBookings = day.data.bookings.filter((b) => b.status !== 'cancelled')
  // The plan, the snapshot beside it and the list all follow the chosen service.
  const bookings = dayBookings.filter((b) => inService(b, service))
  // Counted as Today counts them: a no-show is neither a booking for the day nor its covers, so it is said apart.
  const expected = bookings.filter((b) => b.status !== 'no-show')
  const covers = expected.reduce((sum, b) => sum + b.partySize, 0)
  const noShows = bookings.length - expected.length
  // A failed row action names the party and what was tried, pinned where the host is looking.
  const failedOn = setStatus.variables && dayBookings.find((b) => b.id === setStatus.variables.id)
  const failedAs = setStatus.variables && Object.values(actionsFor).flat().find((a) => a.status === setStatus.variables.status)
  const waiting = (waitlist.data ?? []).filter((w) => w.status === 'waiting' || w.status === 'contacted')
  const tool = 'inline-flex h-9 items-center gap-1.5 rounded-sm border border-field-edge bg-raised px-3 text-s-xs font-medium transition-colors duration-150 ease-[var(--ease-out)] hover:border-ink'
  const arrived = bookings.filter((b) => b.status === 'arrived').sort((x, y) => x.localTime.localeCompare(y.localTime))
  const sittings = counterSittings(bookings)
  const spaceNow = waiting.some((w) => w.canSeatNow)

  // The tasks that interrupt the list open as sheets, so the plan and the bookings keep the full width.
  return (
    <div>
      <div className="min-w-0 space-y-5">
        {/* One toolbar on one line: the screen, its day, the day in a figure, then the host's tools. */}
        <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <h1 className="text-s-xl font-semibold">Floor</h1>
          <div className="w-52 text-s-xs">
            <DateInput inline label="Date" height="h-9" value={date} onChange={onDateChange} />
          </div>
          {/* Every toolbar control stands 36px tall on the same field edge: the date, this figure, the service toggle, the host tools. */}
          <p className="tabular text-s-xs text-muted">
            {`${service === 'all' ? '' : `${services.find((s) => s.value === service)!.label}: `}${expected.length} ${expected.length === 1 ? 'booking' : 'bookings'}, ${covers} covers${noShows > 0 ? ` · ${noShows} no-show` : ''}`}
          </p>
          {/* One service or the whole day: three joined buttons, the chosen one filled and pressed. */}
          <div role="group" aria-label="Service" className="flex h-9 rounded-sm border border-field-edge bg-raised p-0.5 text-s-xs font-medium">
            {services.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={service === option.value}
                onClick={() => setService(option.value)}
                className="min-w-14 rounded-sm px-2.5 text-muted transition-colors duration-150 ease-[var(--ease-out)] hover:text-ink aria-pressed:bg-ink aria-pressed:text-paper"
              >
                {option.label}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Host tools" className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setFromWaitlist(null)
                setSheet('phone')
              }}
              className={tool}
            >
              <Phone size={14} strokeWidth={1.5} aria-hidden="true" />
              Phone booking
            </button>
            <button type="button" onClick={() => setSheet('walk-in')} className={tool}>
              <UserCheck size={14} strokeWidth={1.5} aria-hidden="true" />
              Seat a walk-in
            </button>
            <button type="button" onClick={() => setSheet('waitlist')} className={tool}>
              <Clock size={14} strokeWidth={1.5} aria-hidden="true" />
              {`Waitlist (${waiting.length})`}
              {spaceNow && <SpaceNow nested />}
            </button>
          </div>
        </header>

        <p id="floor-notice" role="status" tabIndex={-1} className="flex items-start gap-1.5 font-medium focus:outline-hidden empty:hidden">
          {notice && <CircleCheck size={16} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0 text-success" />}
          {notice}
        </p>
        <ActionAlert error={markWaitlist.error} subject={`${waitlistName || 'The guest'} is still on the waitlist`} onDismiss={() => markWaitlist.reset()} />

        <ActionAlert error={setStatus.error} subject={`${failedAs?.label ?? 'Change'} for ${failedOn?.guestName ?? 'this booking'}`} onDismiss={() => setStatus.reset()} />

        {/* The room and, beside it from xl, what needs the host now: who is waiting, who has arrived, how the counter fills. */}
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className={`${card} min-w-0 p-3`}>
            <FloorPlan resources={day.data.resources} bookings={bookings} now={now} />
          </div>

          <section aria-label="Service snapshot" className="grid gap-4 sm:grid-cols-3 xl:grid-cols-1">
            <div className={card}>
              <div className="flex items-center justify-between gap-2 border-b border-rule px-3 py-2">
                <h2 className="font-semibold">Waiting</h2>
                <span className="tabular text-s-xs text-muted">{waiting.length}</span>
              </div>
              {waiting.length === 0 ? (
                <p className="px-3 py-2.5 text-muted">Nobody on the waitlist.</p>
              ) : (
                <ul aria-label="Waiting now" className="tabular divide-y divide-rule">
                  {waiting.slice(0, 4).map((w) => (
                    <li key={w.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{w.name}</span>
                        <span className="block text-s-xs text-muted">{`${w.partySize} · ${areaName[w.area] ?? w.area}`}</span>
                      </span>
                      {w.canSeatNow && <SpaceNow />}
                    </li>
                  ))}
                </ul>
              )}
              <div className="border-t border-rule p-2">
                <button type="button" onClick={() => setSheet('waitlist')} className="h-8 w-full rounded-sm border border-field-edge text-s-xs font-medium transition-colors duration-150 ease-[var(--ease-out)] hover:border-ink">
                  {waiting.length > 4 ? `Open the waitlist, ${waiting.length - 4} more` : 'Open the waitlist'}
                </button>
              </div>
            </div>

            <div className={`${card} ${arrived.length > 0 ? 'border-l-4 border-l-warning' : ''}`}>
              <div className="flex items-center justify-between gap-2 border-b border-rule px-3 py-2">
                <h2 className="font-semibold">Arrived, to seat</h2>
                <span className="tabular text-s-xs text-muted">{arrived.length}</span>
              </div>
              {arrived.length === 0 ? (
                <p className="px-3 py-2.5 text-muted">Nobody is waiting to be seated.</p>
              ) : (
                <ul aria-label="Arrived, to seat" className="tabular divide-y divide-rule">
                  {arrived.map((b) => (
                    <li key={b.id} className="flex items-baseline justify-between gap-2 px-3 py-2">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{b.guestName}</span>
                        <span className="block text-s-xs text-muted">{`Booked ${b.localTime} · ${b.partySize}`}</span>
                      </span>
                      <span className="rounded-sm border border-ink px-1.5 text-s-xs font-semibold whitespace-nowrap">{b.tables.join(' + ') || (b.area === 'counter' ? 'Counter' : 'No table')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className={card}>
              <div className="flex items-center justify-between gap-2 border-b border-rule px-3 py-2">
                <h2 className="font-semibold">Counter</h2>
                <span className="tabular text-s-xs text-muted">{`${counterSeats} seats`}</span>
              </div>
              {sittings.length === 0 ? (
                <p className="px-3 py-2.5 text-muted">No sittings booked.</p>
              ) : (
                <ul aria-label="Counter sittings" className="tabular space-y-3 px-3 py-3">
                  {sittings.map((sitting) => {
                    const tones = counterStoolTones(bookings, sitting.time, now)
                    const lateCount = tones.filter((t) => t === 'late').length
                    return (
                      <li key={sitting.time}>
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="font-semibold">{sitting.time}</span>
                          <span className="flex items-baseline gap-2 text-s-xs">
                            {lateCount > 0 && <span className="font-semibold text-error">{`${lateCount} late`}</span>}
                            <span className="text-muted">{`${sitting.taken} / ${counterSeats} seats`}</span>
                          </span>
                        </span>
                        {/* Each seat box mirrors the floor map's sitting tone so late, arrived, booked and seated never flatten into one black fill. */}
                        <span aria-hidden="true" className="mt-1.5 flex gap-0.5">
                          {Array.from({ length: counterSeats }, (_, seat) => {
                            const tone: FloorTone = tones.at(seat) ?? 'free'
                            return <span key={seat} data-seat={tone === 'free' ? 'free' : 'taken'} className={`h-2 flex-1 rounded-sm border ${counterSeatBox[tone]}`} />
                          })}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>

        {/* relative: the header's screen-reader text is absolutely placed and must stay inside the scroll frame. */}
        <div className={`${card} relative overflow-x-auto`}>
        {/*
          From sm up a table; on a phone each booking stacks into a block of its own (who, how many
          and where; then allergies and notes in full; then the status and the next step), so nothing
          sits off screen. The explicit roles keep it a table for screen readers in browsers that drop
          a table's meaning once its rows stop displaying as rows.

          From sm a row is read from a host stand, at a glance and at a step back: its time, guest,
          party and table take the 16.8px step, its notes the 14px one; the reference, the pills and
          the buttons keep the small step. Every column is named, the row's actions included.
        */}
        <table role="table" aria-label="Bookings" className="tabular w-full border-collapse text-left max-sm:block sm:min-w-[50rem]">
          <thead role="rowgroup" className="border-b border-rule bg-surface/60 text-s-xs text-muted max-sm:sr-only">
            <tr role="row">
              <th role="columnheader" scope="col" className={headingCell}>Time</th>
              <th role="columnheader" scope="col" className={headingCell}>Guest</th>
              <th role="columnheader" scope="col" className={`${headingCell} text-right`}>Party</th>
              <th role="columnheader" scope="col" className={headingCell}>Table</th>
              <th role="columnheader" scope="col" className={headingCell}>Notes</th>
              <th role="columnheader" scope="col" className={headingCell}>Status</th>
              <th role="columnheader" scope="col" className={`${headingCell} text-right sm:pr-4`}>Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="max-sm:block">
            {bookings.length === 0 && (
              <tr role="row" className="max-sm:block">
                <td role="cell" colSpan={7} className="px-4 py-3 text-muted max-sm:block max-sm:px-3">
                  {service === 'all' ? 'No bookings for this day.' : `No ${service} bookings for this day.`}
                </td>
              </tr>
            )}
            {bookings.map((b) => {
              const StatusIcon = statusLook[b.status].icon
              return (
              <tr
                key={b.id}
                role="row"
                aria-label={`${b.localTime} ${b.guestName}`}
                className="border-b border-rule align-top last:border-b-0 max-sm:grid max-sm:grid-cols-[2.75rem_minmax(0,1fr)_auto_auto] max-sm:items-baseline max-sm:gap-x-3 max-sm:gap-y-1.5 max-sm:px-3 max-sm:py-3 sm:text-s-lg sm:leading-snug"
              >
                <td role="cell" className={`${bookingCell} font-semibold max-sm:row-start-1`}>{b.localTime}</td>
                <td role="cell" className={`${bookingCell} max-sm:row-start-1 sm:whitespace-nowrap`}>
                  <span className="font-medium">{b.guestName}</span>
                  {/* An anonymous walk-in is already called "Walk-in"; the tag would only repeat it. */}
                  {b.isWalkIn && !isUnnamedWalkIn(b) && <span className="ml-2 text-s-xs text-muted">walk-in</span>}
                  <span className="block text-s-xs text-muted">{b.reference}</span>
                </td>
                <td role="cell" className={`${bookingCell} text-right whitespace-nowrap max-sm:row-start-1`}>
                  {b.partySize}
                  {/* Without the column headers, a bare number on a phone needs its word. */}
                  <span className="sm:sr-only">{b.partySize === 1 ? ' guest' : ' guests'}</span>
                </td>
                <td role="cell" className={`${bookingCell} font-medium max-sm:row-start-1`}>{b.tables.join(' + ') || (b.area === 'counter' ? 'Counter' : '—')}</td>
                {/* On a phone the notes, then the status and actions, run under the guest's name. */}
                <td role="cell" className={`${bookingCell} space-y-1 text-s-xs sm:text-s-base max-sm:col-start-2 max-sm:-col-end-1 max-sm:row-start-2 max-sm:empty:hidden`}>
                  {b.allergies.length > 0 && (
                    <span className={`${pill} border-error bg-error-soft font-semibold whitespace-normal`}>
                      <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-error" />
                      {`Allergy: ${b.allergies.join(', ')}`}
                    </span>
                  )}
                  {[b.occasion, b.dietaryNotes, b.seatingPreference, b.notes].filter(Boolean).map((note) => (
                    <span key={note} className="block text-muted">
                      {note}
                    </span>
                  ))}
                  {!b.depositSettled && <span className="block text-muted">Deposit not paid</span>}
                </td>
                {/*
                  On a phone one action sits beside the status, in columns of its own; several (Arrived, Seat,
                  No-show) take a line of their own beneath it, so the status and lateness never run under them.
                */}
                <td role="cell" className={`${bookingCell} max-sm:col-start-2 max-sm:row-start-3 max-sm:self-center max-sm:justify-self-start ${(actionsFor[b.status] ?? []).length > 1 ? 'max-sm:-col-end-1' : 'max-sm:col-end-3'}`}>
                  <span className={`${pill} ${statusLook[b.status].tone}`}>
                    <StatusIcon size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
                    {statusLabel[b.status]}
                  </span>
                  {lateBy(b) > 0 && (
                    <span className="mt-1 flex items-center gap-1 text-s-xs font-semibold">
                      <Clock size={14} strokeWidth={1.5} aria-hidden="true" className="text-error" />
                      Late {lateness(lateBy(b))}
                    </span>
                  )}
                </td>
                <td role="cell" className={`py-2 text-right whitespace-nowrap max-sm:-col-end-1 max-sm:self-center max-sm:justify-self-end max-sm:py-0 sm:pr-4 ${(actionsFor[b.status] ?? []).length > 1 ? 'max-sm:col-start-2 max-sm:row-start-4' : 'max-sm:col-start-3 max-sm:row-start-3'}`}>
                  <div className="flex justify-end gap-1.5">
                    {(actionsFor[b.status] ?? []).map((a, i) => (
                      <button
                        key={a.status}
                        type="button"
                        data-rank={i === 0 ? 'primary' : 'secondary'}
                        data-tone={a.status === 'no-show' ? 'destructive' : undefined}
                        aria-label={`${a.label}: ${b.guestName}`}
                        onClick={() => setStatus.mutate({ id: b.id, status: a.status })}
                        className={i === 0 ? (b.status === 'arrived' ? rowAction.urgent : rowAction.primary) : a.status === 'no-show' ? rowAction.destructive : rowAction.secondary}
                      >
                        {a.label}
                      </button>
                    ))}
                    {b.status === 'seated' && (
                      <button type="button" data-rank="primary" aria-label={`Close bill: ${b.guestName}`} onClick={() => setBillFor(b)} className={rowAction.primary}>
                        Close bill
                      </button>
                    )}
                  </div>
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
        </div>
      </div>

      <Sheet label={billFor ? `Bill: ${billFor.guestName}` : 'Bill'} open={billFor !== null} onClose={() => setBillFor(null)} onClosed={afterSheet}>
        {billFor && (
          <BillForm
            key={billFor.id}
            booking={billFor}
            onCancel={() => setBillFor(null)}
            onClosed={(bill) => {
              setNotice(`Bill closed: ${formatMoney(bill.gross, 'en')} for ${billFor.guestName}`)
              focusNotice.current = true
              setBillFor(null)
            }}
          />
        )}
      </Sheet>
      <Sheet label="Phone booking" open={sheet === 'phone'} onClose={() => setSheet(null)} onClosed={afterSheet}>
        <PhoneBookingForm
          key={fromWaitlist?.id ?? 'new'}
          date={date}
          from={fromWaitlist ?? undefined}
          onBooked={(message) => {
            // A booking made from the waitlist takes the guest off it.
            if (fromWaitlist) {
              setWaitlistName(fromWaitlist.name)
              markWaitlist.mutate({ id: fromWaitlist.id, status: 'booked' })
            }
            setFromWaitlist(null)
            done(message)
          }}
        />
      </Sheet>
      <Sheet label="Seat a walk-in" open={sheet === 'walk-in'} onClose={() => setSheet(null)} onClosed={afterSheet}>
        <WalkInForm onSeated={(name, tables) => done(`Walk-in seated: ${name} at ${tables.join(' + ')}`)} />
      </Sheet>
      <Sheet label="Waitlist" open={sheet === 'waitlist'} onClose={() => setSheet(null)}>
        <Waitlist
          closedToday={days.isSuccess && !days.data.isOpen(date)}
          entries={waiting}
          onBook={(entry) => {
            setFromWaitlist(entry)
            setSheet('phone')
          }}
        />
      </Sheet>
    </div>
  )
}

function WalkInForm({ onSeated }: { onSeated: (name: string, tables: string[]) => void }) {
  const walkIn = useWalkIn()
  const [partySize, setPartySize] = useState('2')
  const [guestName, setGuestName] = useState('')
  const [area, setArea] = useState('dining-room')
  const [tried, setTried] = useState(false)
  const party = Number(partySize)
  const partyProblem = tried && !(Number.isInteger(party) && party >= 1 && party <= 12) ? 'Enter a party of 1 to 12.' : null

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (!(Number.isInteger(party) && party >= 1 && party <= 12)) return
    const partySize = party
    walkIn.mutate({ area, partySize, guestName }, { onSuccess: (b) => onSeated(b.guestName, b.tables) })
  }

  return (
    <form aria-labelledby="walk-in-title" onSubmit={submit} noValidate className="space-y-3">
      <h2 id="walk-in-title" className="flex items-center gap-2 font-semibold">
        <UserCheck size={16} strokeWidth={1.5} aria-hidden="true" />
        Seat a walk-in
      </h2>
      <div className="grid grid-cols-[1fr_4rem] gap-2">
        <label className="text-s-xs">
          <span className="block font-medium">Name (optional)</span>
          <input value={guestName} onChange={(e) => setGuestName(e.target.value)} className="mt-1 h-8 w-full rounded-sm border border-field-edge bg-paper px-2" />
        </label>
        <label className="text-s-xs">
          <span className="block font-medium">Party</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={12}
            value={partySize}
            onChange={(e) => setPartySize(e.target.value)}
            aria-invalid={partyProblem ? true : undefined}
            aria-describedby={partyProblem ? 'walk-in-party-error' : undefined}
            className="mt-1 h-8 w-full rounded-sm border border-field-edge bg-paper px-2 aria-invalid:border-error"
          />
        </label>
      </div>
      {partyProblem && <FormAlert>{partyProblem}</FormAlert>}
      <span id="walk-in-party-error" className="sr-only">
        {partyProblem ?? ''}
      </span>
      <label className="block text-s-xs">
        <span className="block font-medium">Where</span>
        <select value={area} onChange={(e) => setArea(e.target.value)} className="mt-1 h-8 w-full rounded-sm border border-field-edge bg-paper px-2">
          <option value="dining-room">Dining room</option>
          <option value="tatami-room">Tatami room</option>
        </select>
      </label>
      {walkIn.isError && (
        <FormAlert>{staffProblem(walkIn.error, 'Could not seat the walk-in.')}</FormAlert>
      )}
      <button type="submit" disabled={walkIn.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60">
        Seat now
      </button>
    </form>
  )
}

/** A waiting guest is first contacted, then booked or let go; each shows only its next step. */
function Waitlist({ entries, onBook, closedToday }: { entries: WaitlistEntry[]; onBook: (entry: WaitlistEntry) => void; closedToday: boolean }) {
  const update = useWaitlistStatus()
  const failedOn = update.variables && entries.find((e) => e.id === update.variables.id)
  return (
    <section aria-labelledby="waitlist-title">
      <h2 id="waitlist-title" className="flex items-center gap-2 font-semibold">
        <Clock size={16} strokeWidth={1.5} aria-hidden="true" />
        Waitlist
      </h2>
      <ActionAlert
        error={update.error}
        subject={`${update.variables?.status === 'removed' ? 'Remove' : 'Mark contacted'} for ${failedOn?.name ?? 'this guest'}`}
        onDismiss={() => update.reset()}
      />
      {closedToday && entries.length > 0 && <p className="mt-1 text-muted">Closed today, so nobody waiting can be seated.</p>}
      {entries.length === 0 ? (
        <p className="mt-1 text-muted">Nobody is waiting for this day.</p>
      ) : (
        <ul aria-label="Waitlist" className="mt-2 divide-y divide-rule">
          {entries.map((e) => (
            <li key={e.id} className="py-2">
              <p className="flex items-center justify-between gap-2">
                <span className="font-medium">{e.name}</span>
                {e.canSeatNow ? <span className="text-s-xs font-semibold">Space now</span> : !closedToday && <span className="text-s-xs text-muted">Still full</span>}
              </p>
              <p className="text-s-xs text-muted">
                {e.service}, {e.area.replace('-', ' ')}, {e.partySize} guests · {e.phone || e.email}
                {e.status === 'contacted' && ' · contacted'}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button type="button" onClick={() => onBook(e)} className={e.canSeatNow || e.status === 'contacted' ? rowAction.primary : rowAction.secondary}>
                  Book
                </button>
                {e.status === 'waiting' && (
                  <button type="button" onClick={() => update.mutate({ id: e.id, status: 'contacted' })} className={rowAction.secondary}>
                    Mark contacted
                  </button>
                )}
                <button type="button" onClick={() => update.mutate({ id: e.id, status: 'removed' })} className={rowAction.destructive}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * Room has come free for someone waiting: said in words on a success tint, with its dot. On its own
 * it is a pill; nested in the Waitlist button it takes the button's own 2px corner, so the two
 * shapes sit one inside the other rather than a round end against a square one.
 */
function SpaceNow({ nested = false }: { nested?: boolean }) {
  return (
    <span className={`ml-1 inline-flex items-center gap-1 border border-success bg-success-soft px-1.5 text-s-xs font-medium whitespace-nowrap text-ink ${nested ? 'rounded-sm' : 'rounded-full'}`}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
      Space now
    </span>
  )
}
