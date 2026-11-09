import { CircleAlert, Clock, Phone, UserCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ApiProblem } from '../../app/api'
import { formatMoney } from '../../app/format'
import { BillForm } from './BillForm'
import { FloorPlan } from './FloorPlan'
import { PhoneBookingForm } from './PhoneBookingForm'
import { Sheet } from './Sheet'
import { statusLabel, useFloor, useSetStatus, useWaitlistStatus, useWalkIn, type FloorBooking, type FloorStatus, type WaitlistEntry } from './floorApi'
import { DateInput } from '../ui/fields'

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

/** The host stand: who is coming, where they sit, what is happening on each table. */
export function FloorPage({ date, onDateChange }: { date: string; onDateChange: (date: string) => void }) {
  const { day, waitlist } = useFloor(date)
  const setStatus = useSetStatus()
  const [billFor, setBillFor] = useState<FloorBooking | null>(null)
  const [sheet, setSheet] = useState<'phone' | 'walk-in' | 'waitlist' | null>(null)
  const [notice, setNotice] = useState('')
  const [fromWaitlist, setFromWaitlist] = useState<WaitlistEntry | null>(null)
  const markWaitlist = useWaitlistStatus()
  const done = (message: string) => {
    setNotice(message)
    setSheet(null)
  }

  if (day.isPending) return <p className="text-muted">Loading the floor…</p>
  if (day.isError) return <p role="alert">The floor could not be loaded. Refresh to try again.</p>

  const bookings = day.data.bookings.filter((b) => b.status !== 'cancelled')
  const covers = bookings.filter((b) => b.status !== 'no-show').reduce((sum, b) => sum + b.partySize, 0)
  const failure = setStatus.error instanceof ApiProblem ? setStatus.error.title : null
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
          <p role="status" className="min-w-0 flex-1 pb-1.5 text-muted">
            {notice}
          </p>
          <p className="tabular pb-1.5 text-muted">
            {bookings.length} bookings, {covers} covers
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

        {failure && (
          <p role="alert" className="flex items-center gap-2 text-error">
            <CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" />
            {failure}
          </p>
        )}

        <FloorPlan resources={day.data.resources} bookings={bookings} />

        {/* relative: the header's screen-reader text is absolutely placed and must stay inside the scroll frame. */}
        <div className="relative overflow-x-auto">
        <table aria-label="Bookings" className="tabular w-full min-w-[44rem] border-collapse text-left">
          <thead className="border-b border-rule text-s-xs text-muted">
            <tr>
              <th scope="col" className="py-1 pr-3 font-medium">Time</th>
              <th scope="col" className="py-1 pr-3 font-medium">Guest</th>
              <th scope="col" className="py-1 pr-3 text-right font-medium">Party</th>
              <th scope="col" className="py-1 pr-3 font-medium">Table</th>
              <th scope="col" className="py-1 pr-3 font-medium">Notes</th>
              <th scope="col" className="py-1 pr-3 font-medium">Status</th>
              <th scope="col" className="py-1"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => (
              <tr key={b.id} aria-label={`${b.localTime} ${b.guestName}`} className="border-b border-rule align-top">
                <td className="py-2 pr-3">{b.localTime}</td>
                <td className="py-2 pr-3 whitespace-nowrap">
                  <span className="font-medium">{b.guestName}</span>
                  {b.isWalkIn && <span className="ml-2 text-s-xs text-muted">walk-in</span>}
                  <span className="block text-s-xs text-muted">{b.reference}</span>
                </td>
                <td className="py-2 pr-3 text-right">{b.partySize}</td>
                <td className="py-2 pr-3">{b.tables.join(' + ') || (b.area === 'counter' ? 'Counter' : '—')}</td>
                <td className="py-2 pr-3 text-s-xs">
                  {b.allergies.length > 0 && (
                    <span className="flex items-center gap-1 font-medium">
                      <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="text-error" />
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
                <td className="py-2 pr-3">{statusLabel[b.status]}</td>
                <td className="py-2 text-right whitespace-nowrap">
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

      <Sheet label={billFor ? `Bill: ${billFor.guestName}` : 'Bill'} open={billFor !== null} onClose={() => setBillFor(null)}>
        {billFor && (
          <BillForm
            key={billFor.id}
            booking={billFor}
            onCancel={() => setBillFor(null)}
            onClosed={(bill) => {
              setNotice(`Bill closed: ${formatMoney(bill.gross, 'en')} for ${billFor.guestName}`)
              setBillFor(null)
            }}
          />
        )}
      </Sheet>
      <Sheet label="Phone booking" open={sheet === 'phone'} onClose={() => setSheet(null)}>
        <PhoneBookingForm
          key={fromWaitlist?.id ?? 'new'}
          date={date}
          from={fromWaitlist ?? undefined}
          onBooked={(message) => {
            // A booking made from the waitlist takes the guest off it.
            if (fromWaitlist) markWaitlist.mutate({ id: fromWaitlist.id, status: 'booked' })
            setFromWaitlist(null)
            done(message)
          }}
        />
      </Sheet>
      <Sheet label="Seat a walk-in" open={sheet === 'walk-in'} onClose={() => setSheet(null)}>
        <WalkInForm onSeated={(name, tables) => done(`Walk-in seated: ${name} at ${tables.join(' + ')}`)} />
      </Sheet>
      <Sheet label="Waitlist" open={sheet === 'waitlist'} onClose={() => setSheet(null)}>
        <Waitlist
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
  const [partySize, setPartySize] = useState(2)
  const [guestName, setGuestName] = useState('')
  const [area, setArea] = useState('dining-room')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    walkIn.mutate({ area, partySize, guestName }, { onSuccess: (b) => onSeated(b.guestName, b.tables) })
  }

  return (
    <form aria-labelledby="walk-in-title" onSubmit={submit} className="space-y-3">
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
          <input type="number" min={1} max={12} value={partySize} onChange={(e) => setPartySize(Number(e.target.value))} className="mt-1 h-8 w-full rounded-sm border border-rule bg-paper px-2" />
        </label>
      </div>
      <label className="block text-s-xs">
        <span className="block font-medium">Where</span>
        <select value={area} onChange={(e) => setArea(e.target.value)} className="mt-1 h-8 w-full rounded-sm border border-rule bg-paper px-2">
          <option value="dining-room">Dining room</option>
          <option value="tatami-room">Tatami room</option>
        </select>
      </label>
      {walkIn.isError && (
        <p role="alert" className="text-s-xs text-error">
          {walkIn.error instanceof ApiProblem ? walkIn.error.title : 'Could not seat the walk-in.'}
        </p>
      )}
      <button type="submit" disabled={walkIn.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60">
        Seat now
      </button>
    </form>
  )
}

/** A waiting guest is first contacted, then booked or let go; each shows only its next step. */
function Waitlist({ entries, onBook }: { entries: WaitlistEntry[]; onBook: (entry: WaitlistEntry) => void }) {
  const update = useWaitlistStatus()
  return (
    <section aria-labelledby="waitlist-title">
      <h2 id="waitlist-title" className="flex items-center gap-2 font-semibold">
        <Clock size={16} strokeWidth={1.5} aria-hidden="true" />
        Waitlist
      </h2>
      {entries.length === 0 ? (
        <p className="mt-1 text-muted">Nobody is waiting for this day.</p>
      ) : (
        <ul aria-label="Waitlist" className="mt-2 divide-y divide-rule">
          {entries.map((e) => (
            <li key={e.id} className="py-2">
              <p className="flex items-center justify-between gap-2">
                <span className="font-medium">{e.name}</span>
                {e.canSeatNow ? <span className="text-s-xs font-semibold">Space now</span> : <span className="text-s-xs text-muted">Still full</span>}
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
