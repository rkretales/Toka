import { CircleAlert, CircleCheck, Clock, Phone, UserCheck } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { formatMoney, nowIn, todayIn } from '../../app/format'
import { BillForm } from './BillForm'
import { FloorPlan } from './FloorPlan'
import { PhoneBookingForm } from './PhoneBookingForm'
import { Sheet } from './Sheet'
import { statusLabel, useFloor, useSetStatus, useWaitlistStatus, useWalkIn, type FloorBooking, type FloorStatus, type WaitlistEntry } from './floorApi'
import { staffProblem } from '../ui/problems'
import { useOpenDays, useRestaurant } from '../../guest/booking/bookingApi'
import { ActionAlert } from '../ui/ActionAlert'
import { DateInput, FormAlert } from '../ui/fields'
import { lateness } from '../ui/lateness'

/** The likely next step first; it is the one outlined button, the others are quieter. */
const actionsFor: Record<string, { status: FloorStatus; label: string }[]> = {
  confirmed: [
    { status: 'arrived', label: 'Arrived' },
    { status: 'seated', label: 'Seated' },
    { status: 'no-show', label: 'No-show' },
  ],
  arrived: [{ status: 'seated', label: 'Seated' }],
}

const rowAction = {
  primary: 'ml-1 h-8 rounded-sm border border-ink px-2 text-s-xs font-medium hover:bg-surface',
  secondary: 'ml-1 h-8 rounded-sm px-2 text-s-xs text-muted underline underline-offset-2 hover:text-ink',
}

/** A bookings cell: padded as a table cell from sm up, a plain item of the stacked row on a phone. */
const bookingCell = 'py-2 pr-3 max-sm:py-0 max-sm:pr-0'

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

  const bookings = day.data.bookings.filter((b) => b.status !== 'cancelled')
  // Counted as Today counts them: a no-show is neither a booking for the day nor its covers, so it is said apart.
  const expected = bookings.filter((b) => b.status !== 'no-show')
  const covers = expected.reduce((sum, b) => sum + b.partySize, 0)
  const noShows = bookings.length - expected.length
  // A failed row action names the party and what was tried, pinned where the host is looking.
  const failedOn = setStatus.variables && bookings.find((b) => b.id === setStatus.variables.id)
  const failedAs = setStatus.variables && Object.values(actionsFor).flat().find((a) => a.status === setStatus.variables.status)
  const waiting = (waitlist.data ?? []).filter((w) => w.status === 'waiting' || w.status === 'contacted')
  const tool = 'inline-flex h-8 items-center gap-1.5 rounded-sm border border-rule px-3 text-s-xs font-medium hover:bg-surface'

  // The tasks that interrupt the list open as sheets, so the plan and the bookings keep the full width.
  return (
    <div>
      <div className="min-w-0 space-y-6">
        <header className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <h1 className="text-s-xl font-semibold">Floor</h1>
          <div className="w-44 text-s-xs">
            <DateInput label="Date" value={date} onChange={onDateChange} />
          </div>
          <p className="tabular ml-auto pb-1.5 text-muted">
            {`${expected.length} ${expected.length === 1 ? 'booking' : 'bookings'}, ${covers} covers${noShows > 0 ? ` · ${noShows} no-show` : ''}`}
          </p>
          <div role="group" aria-label="Host tools" className="flex w-full flex-wrap gap-2 sm:w-auto">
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
              {waiting.some((w) => w.canSeatNow) && <span className="ml-1 rounded-sm bg-ink px-1 text-paper">Space now</span>}
            </button>
          </div>
        </header>

        <p id="floor-notice" role="status" tabIndex={-1} className="flex items-start gap-1.5 font-medium focus:outline-hidden empty:hidden">
          {notice && <CircleCheck size={16} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0 text-success" />}
          {notice}
        </p>
        <ActionAlert error={markWaitlist.error} subject={`${waitlistName || 'The guest'} is still on the waitlist`} onDismiss={() => markWaitlist.reset()} />

        <ActionAlert error={setStatus.error} subject={`${failedAs?.label ?? 'Change'} for ${failedOn?.guestName ?? 'this booking'}`} onDismiss={() => setStatus.reset()} />

        <FloorPlan resources={day.data.resources} bookings={bookings} now={now} />

        {/* relative: the header's screen-reader text is absolutely placed and must stay inside the scroll frame. */}
        <div className="relative overflow-x-auto">
        {/*
          From sm up a table; on a phone each booking stacks into a block of its own (who, how many
          and where; then allergies and notes in full; then the status and the next step), so nothing
          sits off screen. The explicit roles keep it a table for screen readers in browsers that drop
          a table's meaning once its rows stop displaying as rows.
        */}
        <table role="table" aria-label="Bookings" className="tabular w-full border-collapse text-left max-sm:block sm:min-w-[44rem]">
          <thead role="rowgroup" className="border-b border-rule text-s-xs text-muted max-sm:sr-only">
            <tr role="row">
              <th role="columnheader" scope="col" className="py-1 pr-3 font-medium">Time</th>
              <th role="columnheader" scope="col" className="py-1 pr-3 font-medium">Guest</th>
              <th role="columnheader" scope="col" className="py-1 pr-3 text-right font-medium">Party</th>
              <th role="columnheader" scope="col" className="py-1 pr-3 font-medium">Table</th>
              <th role="columnheader" scope="col" className="py-1 pr-3 font-medium">Notes</th>
              <th role="columnheader" scope="col" className="py-1 pr-3 font-medium">Status</th>
              <th role="columnheader" scope="col" className="py-1"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="max-sm:block">
            {bookings.map((b) => (
              <tr
                key={b.id}
                role="row"
                aria-label={`${b.localTime} ${b.guestName}`}
                className="border-b border-rule align-top max-sm:grid max-sm:grid-cols-[2.75rem_minmax(0,1fr)_auto_auto] max-sm:items-baseline max-sm:gap-x-3 max-sm:gap-y-1 max-sm:py-2"
              >
                <td role="cell" className={`${bookingCell} max-sm:row-start-1`}>{b.localTime}</td>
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
                <td role="cell" className={`${bookingCell} max-sm:row-start-1`}>{b.tables.join(' + ') || (b.area === 'counter' ? 'Counter' : '—')}</td>
                {/* On a phone the notes, then the status and actions, run under the guest's name. */}
                <td role="cell" className={`${bookingCell} text-s-xs max-sm:col-start-2 max-sm:-col-end-1 max-sm:row-start-2 max-sm:empty:hidden`}>
                  {b.allergies.length > 0 && (
                    <span className="flex items-center gap-1 font-medium">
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
                  On a phone one action sits beside the status, in columns of its own; several (Arrived, Seated,
                  No-show) take a line of their own beneath it, so the status and lateness never run under them.
                */}
                <td role="cell" className={`${bookingCell} max-sm:col-start-2 max-sm:row-start-3 max-sm:self-center max-sm:justify-self-start ${(actionsFor[b.status] ?? []).length > 1 ? 'max-sm:-col-end-1' : 'max-sm:col-end-3'}`}>
                  {statusLabel[b.status]}
                  {lateBy(b) > 0 && (
                    <span className="flex items-center gap-1 text-s-xs font-medium">
                      <Clock size={14} strokeWidth={1.5} aria-hidden="true" />
                      Late {lateness(lateBy(b))}
                    </span>
                  )}
                </td>
                <td role="cell" className={`py-2 text-right whitespace-nowrap max-sm:-col-end-1 max-sm:self-center max-sm:justify-self-end max-sm:py-0 ${(actionsFor[b.status] ?? []).length > 1 ? 'max-sm:col-start-2 max-sm:row-start-4' : 'max-sm:col-start-3 max-sm:row-start-3'}`}>
                  {(actionsFor[b.status] ?? []).map((a, i) => (
                    <button
                      key={a.status}
                      type="button"
                      data-rank={i === 0 ? 'primary' : 'secondary'}
                      aria-label={`${a.label}: ${b.guestName}`}
                      onClick={() => setStatus.mutate({ id: b.id, status: a.status })}
                      className={i === 0 ? rowAction.primary : rowAction.secondary}
                    >
                      {a.label}
                    </button>
                  ))}
                  {b.status === 'seated' && (
                    <button type="button" data-rank="primary" aria-label={`Close bill: ${b.guestName}`} onClick={() => setBillFor(b)} className={rowAction.primary}>
                      Close bill
                    </button>
                  )}
                </td>
              </tr>
            ))}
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
          <input value={guestName} onChange={(e) => setGuestName(e.target.value)} className="mt-1 h-8 w-full rounded-sm border border-rule bg-paper px-2" />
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
            className="mt-1 h-8 w-full rounded-sm border border-rule bg-paper px-2 aria-invalid:border-error"
          />
        </label>
      </div>
      {partyProblem && <FormAlert>{partyProblem}</FormAlert>}
      <span id="walk-in-party-error" className="sr-only">
        {partyProblem ?? ''}
      </span>
      <label className="block text-s-xs">
        <span className="block font-medium">Where</span>
        <select value={area} onChange={(e) => setArea(e.target.value)} className="mt-1 h-8 w-full rounded-sm border border-rule bg-paper px-2">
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
              <div className="mt-1 flex flex-wrap gap-1">
                <button type="button" onClick={() => onBook(e)} className={e.canSeatNow || e.status === 'contacted' ? rowAction.primary.replace('ml-1 ', '') : 'h-8 rounded-sm border border-rule px-2 text-s-xs hover:bg-surface'}>
                  Book
                </button>
                {e.status === 'waiting' && (
                  <button type="button" onClick={() => update.mutate({ id: e.id, status: 'contacted' })} className={rowAction.secondary.replace('ml-1 ', '')}>
                    Mark contacted
                  </button>
                )}
                <button type="button" onClick={() => update.mutate({ id: e.id, status: 'removed' })} className={rowAction.secondary.replace('ml-1 ', '')}>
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
