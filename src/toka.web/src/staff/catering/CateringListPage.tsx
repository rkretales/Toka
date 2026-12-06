import { Link } from '@tanstack/react-router'
import { CircleAlert, Clock } from 'lucide-react'
import { useState } from 'react'
import { addDays, formatDate } from '../../app/dates'
import { formatMoney, localeFor, todayIn } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { cell, figure, firstCell, firstHeadCell, headCell, TableFrame } from '../ui/table'
import { statusLabels, useCateringEvents, type EventRow } from './cateringAdminApi'

type View = 'needs' | 'upcoming' | 'past'

const views: { key: View; label: string; explains: string; empty: string }[] = [
  { key: 'needs', label: 'Needs action', explains: 'Enquiries to quote, overdue balances, and events in the next 7 days that are not paid in full. Soonest first.', empty: 'Nothing needs action.' },
  { key: 'upcoming', label: 'Upcoming', explains: 'Every open event from today on, soonest first.', empty: 'No upcoming events.' },
  { key: 'past', label: 'Past', explains: 'Events that have taken place, been cancelled or expired. Most recent first.', empty: 'No past events yet.' },
]

/** As the staff date fields write it: Thu 5 Nov 2026. */
const longDate = (date: string) => formatDate(date, localeFor('en'), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

const isClosed = (e: EventRow) => e.status === 'cancelled' || e.status === 'expired'

/**
 * Whether an Event needs someone now: an enquiry to quote, a balance that is overdue or due today,
 * or an event within the week that is not yet paid in full (a quote not accepted, or a balance
 * still open).
 */
function needsAction(e: EventRow, today: string) {
  if (e.balanceOverdue) return true
  if (e.eventDate < today || isClosed(e)) return false
  if (e.status === 'enquiry') return true
  if (e.status === 'confirmed' && e.balanceDueOn === today) return true
  return e.eventDate <= addDays(today, 7) && (e.status === 'quoted' || e.status === 'confirmed')
}

/** What happens next for an Event, in words; how loudly depends on whether it needs action. */
function nextStep(e: EventRow, today: string): { text: string; tone: 'overdue' | 'today' | 'plain' } | null {
  if (e.balanceOverdue) return { text: `Balance overdue since ${longDate(e.balanceDueOn)}`, tone: 'overdue' }
  if (e.eventDate < today || isClosed(e)) return null
  if (e.status === 'enquiry') return { text: 'Send a quote', tone: 'plain' }
  if (e.status === 'quoted') return { text: 'Quote not accepted yet', tone: 'plain' }
  if (e.status === 'confirmed') return e.balanceDueOn === today ? { text: 'Balance due today', tone: 'today' } : { text: `Balance due ${longDate(e.balanceDueOn)}`, tone: 'plain' }
  if (e.status === 'balance-paid') return { text: 'Paid in full', tone: 'plain' }
  return null
}

const when = (e: EventRow) => `${e.eventDate} ${e.startTime}`

/**
 * The catering pipeline, triaged: it opens on what needs someone (or, when nothing does, on what is
 * coming), soonest first, with each row saying what happens next.
 */
export function CateringListPage() {
  const events = useCateringEvents()
  const restaurant = useRestaurant()
  const [chosen, setChosen] = useState<View | null>(null)

  if (events.isError) return <p role="alert">Catering events could not be loaded. Refresh to try again.</p>
  if (events.isPending || !restaurant.data) return <p className="text-muted">Loading events…</p>

  const today = todayIn(restaurant.data.timeZone)
  const lists: Record<View, EventRow[]> = {
    needs: events.data.filter((e) => needsAction(e, today)).sort((a, b) => when(a).localeCompare(when(b))),
    upcoming: events.data.filter((e) => e.eventDate >= today && !isClosed(e)).sort((a, b) => when(a).localeCompare(when(b))),
    past: events.data.filter((e) => e.eventDate < today || isClosed(e)).sort((a, b) => when(b).localeCompare(when(a))),
  }
  const view = chosen ?? (lists.needs.length > 0 ? 'needs' : 'upcoming')
  const shown = views.find((v) => v.key === view)!
  const rows = lists[view]

  return (
    <section aria-labelledby="catering-title" className="space-y-4">
      <h1 id="catering-title" className="text-s-xl font-semibold">
        Catering
      </h1>

      <div className="space-y-2">
        <div role="group" aria-label="Show" className="inline-flex flex-wrap rounded-sm border border-field-edge">
          {views.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={view === v.key}
              onClick={() => setChosen(v.key)}
              className="inline-flex h-8 items-center gap-2 border-field-edge px-3 not-first:border-l hover:bg-surface aria-pressed:bg-ink aria-pressed:font-medium aria-pressed:text-paper"
            >
              {v.label}
              <span className="tabular text-s-xs opacity-80">{lists[v.key].length}</span>
            </button>
          ))}
        </div>
        <p className="text-s-xs text-muted">{shown.explains}</p>
      </div>

      {events.data.length === 0 ? (
        <p className="text-muted">No catering enquiries yet.</p>
      ) : rows.length === 0 ? (
        <p className="text-muted">{shown.empty}</p>
      ) : (
        <TableFrame>
          <table aria-label="Catering events" className="tabular w-full min-w-[62rem] border-collapse text-left">
            <thead>
              <tr>
                <th scope="col" className={`${headCell} ${firstHeadCell}`}>Date</th>
                <th scope="col" className={headCell}>Reference</th>
                <th scope="col" className={headCell}>Client</th>
                <th scope="col" className={`${headCell} text-right`}>Guests</th>
                <th scope="col" className={headCell}>Status</th>
                <th scope="col" className={`${headCell} text-right`}>Quote</th>
                <th scope="col" className={`${headCell} text-right`}>Paid</th>
                <th scope="col" className={`${headCell} min-w-60`}>Next step</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const isToday = e.eventDate === today
                // Anything falling due today stands out: the event itself, or its balance.
                const dueToday = isToday || (e.status === 'confirmed' && e.balanceDueOn === today)
                const step = nextStep(e, today)
                const urgent = view === 'needs' || needsAction(e, today)
                return (
                  <tr key={e.id} className={`h-9 border-b border-rule ${dueToday ? 'bg-surface' : 'bg-paper'}`}>
                    <td className={`${cell} ${firstCell} whitespace-nowrap`}>
                      <span className={isToday ? 'font-semibold' : undefined}>{isToday ? 'Today' : longDate(e.eventDate)}</span> <span className="text-muted">{e.startTime}</span>
                    </td>
                    <td className={cell}>
                      <Link to="/staff/catering/$eventId" params={{ eventId: e.id }} className="font-medium whitespace-nowrap underline underline-offset-2 hover:text-muted">
                        {e.reference}
                      </Link>
                    </td>
                    <td className={`${cell} min-w-40`}>{e.guestName}</td>
                    <td className={`${cell} ${figure}`}>{e.guests}</td>
                    <td className={`${cell} whitespace-nowrap`}>{statusLabels[e.status]}</td>
                    <td className={`${cell} ${figure}`}>{e.quoteTotal ? formatMoney(e.quoteTotal, 'en') : '—'}</td>
                    <td className={`${cell} ${figure}`}>{formatMoney(e.paid, 'en')}</td>
                    <td className={cell}>
                      {step === null ? (
                        <span className="text-muted">—</span>
                      ) : step.tone === 'overdue' ? (
                        <span className="inline-flex items-start gap-1.5 font-medium text-error">
                          <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="mt-[3px] shrink-0" />
                          {step.text}
                        </span>
                      ) : step.tone === 'today' ? (
                        <span className="inline-flex items-start gap-1.5 font-semibold">
                          <Clock size={14} strokeWidth={1.5} aria-hidden="true" className="mt-[3px] shrink-0" />
                          {step.text}
                        </span>
                      ) : (
                        <span className={urgent ? 'font-medium' : 'text-muted'}>{step.text}</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </TableFrame>
      )}
    </section>
  )
}
