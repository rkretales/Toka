import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { formatDate } from '../../app/dates'
import { formatMoney, localeFor } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import type { CateringStatus } from '../../guest/catering/cateringApi'
import { statusLabels, useCateringEvent, useMoveEvent } from './cateringAdminApi'
import { useDocumentTitle } from '../../app/useDocumentTitle'
import { MissingRecord } from '../ui/MissingRecord'
import { FormAlert } from '../ui/fields'
import { staffProblem } from '../ui/problems'
import { QuoteBuilder } from './QuoteBuilder'

/** A date written out as everywhere in the staff app: Fri 20 Nov 2026. */
const longDate = (date: string) => formatDate(date, localeFor('en'), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

/** The restaurant's calendar day (yyyy-mm-dd) of an instant, such as when a quote was sent. */
const dayIn = (instant: string, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant))

const quotable = new Set(['enquiry', 'quoted', 'expired'])
const cancellable = new Set(['enquiry', 'quoted', 'expired', 'confirmed', 'balance-paid'])

/** The next step after payment (R43): delivered once the balance is in, then completed; cancel at any point before delivery. */
function EventActions({ eventId, status }: { eventId: string; status: CateringStatus }) {
  const move = useMoveEvent(eventId)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const backToCancel = () => {
    setConfirmingCancel(false)
    // Back to Cancel event while it is still offered (kept, or the cancel failed); once cancelled, to the page heading.
    requestAnimationFrame(() => (document.getElementById('event-cancel') ?? document.querySelector<HTMLElement>('main h1'))?.focus())
  }
  const next = status === 'balance-paid' ? { to: 'delivered' as const, label: 'Mark delivered' } : status === 'delivered' ? { to: 'completed' as const, label: 'Mark completed' } : null
  if (!next && !cancellable.has(status)) return null

  return (
    <section aria-label="Event actions" className="flex flex-wrap items-center gap-2">
      {next && (
        // Busy, not disabled, while it goes; once through, focus goes to the status line, which now says the new status.
        <button
          type="button"
          onClick={() => move.isPending || move.mutate(next.to, { onSuccess: () => requestAnimationFrame(() => document.getElementById('event-status')?.focus()) })}
          aria-disabled={move.isPending || undefined}
          className="h-8 rounded-sm bg-ink px-3 text-s-xs font-medium text-paper aria-disabled:opacity-60"
        >
          {next.label}
        </button>
      )}
      {status === 'confirmed' && <p className="text-s-xs text-muted">Waiting for the balance before delivery.</p>}
      {cancellable.has(status) &&
        (confirmingCancel ? (
          <span role="group" aria-label="Cancel this event?" className="inline-flex flex-wrap items-center gap-2">
            <span id="event-cancel-question" tabIndex={-1} className="font-medium focus:outline-hidden">
              Cancel this event? The refund follows the 14-day rule.
            </span>
            <button type="button" onClick={() => move.isPending || move.mutate('cancelled', { onSettled: backToCancel })} aria-disabled={move.isPending || undefined} className="h-8 rounded-sm border border-error px-2 text-s-xs text-error aria-disabled:opacity-60">
              Yes, cancel
            </button>
            <button type="button" onClick={backToCancel} className="h-8 rounded-sm px-2 text-s-xs underline">
              Keep it
            </button>
          </span>
        ) : (
          <button
            id="event-cancel"
            type="button"
            onClick={() => {
              setConfirmingCancel(true)
              requestAnimationFrame(() => document.getElementById('event-cancel-question')?.focus())
            }}
            className="h-8 rounded-sm px-2 text-s-xs text-muted underline"
          >
            Cancel event
          </button>
        ))}
      {move.isError && <FormAlert>{staffProblem(move.error, 'That change did not go through.')}</FormAlert>}
    </section>
  )
}

/** One Catering Event: the enquiry, every Quote Version with its margin, and the next Version. */
export function CateringEventPage({ eventId }: { eventId: string }) {
  const event = useCateringEvent(eventId)
  useDocumentTitle(event.isError ? null : event.data ? `${event.data.reference} · Catering · Tōka staff` : 'Catering · Tōka staff')
  const restaurant = useRestaurant()
  const timeZone = restaurant.data?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  if (event.isPending) return <p className="text-muted">Loading…</p>
  if (event.isError) return <MissingRecord what="event" back={{ to: '/staff/catering', label: 'Back to catering' }} />

  const e = event.data
  const money = (m: { amount: number; currency: string }) => formatMoney(m, 'en')
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-s-xs">
          <Link to="/staff/catering" className="underline underline-offset-2">
            Catering
          </Link>
        </p>
        <h1 className="text-s-xl font-semibold">
          {e.reference} · {e.guestName}
        </h1>
        <p id="event-status" tabIndex={-1} className="text-muted focus:outline-hidden">
          {statusLabels[e.status]} · {longDate(e.eventDate)} {e.startTime} · {e.guests} guests
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <section aria-labelledby="enquiry-title" className="space-y-2">
          <h2 id="enquiry-title" className="text-s-base font-semibold">
            Enquiry
          </h2>
          <dl className="grid grid-cols-[7rem_1fr] gap-y-1 text-s-base">
            <dt className="text-muted">Address</dt>
            <dd>{e.address}</dd>
            <dt className="text-muted">Email</dt>
            <dd>{e.guestEmail}</dd>
            <dt className="text-muted">Phone</dt>
            <dd>{e.guestPhone || '—'}</dd>
            <dt className="text-muted">Message</dt>
            <dd className="whitespace-pre-line">{e.message || '—'}</dd>
            <dt className="text-muted">Deposit paid</dt>
            <dd className="tabular">{money(e.depositPaid)}</dd>
            <dt className="text-muted">Balance paid</dt>
            <dd className="tabular">{money(e.balancePaid)}</dd>
            {e.refunded.amount > 0 && (
              <>
                <dt className="text-muted">Refunded</dt>
                <dd className="tabular">{money(e.refunded)}</dd>
              </>
            )}
          </dl>
        </section>

        <section aria-labelledby="versions-title" className="space-y-3">
          <h2 id="versions-title" className="text-s-base font-semibold">
            Quote versions
          </h2>
          {e.versions.length === 0 && <p className="text-muted">No quote sent yet.</p>}
          {e.versions.map((v) => (
            <table key={v.number} aria-label={`Version ${v.number}`} className="tabular w-full border-collapse text-left text-s-base">
              <caption className="pb-1 text-left text-s-xs text-muted">
                Version {v.number} · {v.guests} guests · sent {longDate(dayIn(v.sentAt, timeZone))} · {money(v.gross)} gross, {money(v.net)} net
                {v.foodCostPercent !== null && ` · food cost ${v.foodCostPercent}%`}
              </caption>
              <thead className="border-b border-rule text-s-xs text-muted">
                <tr>
                  <th scope="col" className="py-1 font-medium">Line</th>
                  <th scope="col" className="py-1 text-right font-medium">Qty</th>
                  <th scope="col" className="py-1 text-right font-medium">Each</th>
                  <th scope="col" className="py-1 text-right font-medium">Gross</th>
                  <th scope="col" className="py-1 text-right font-medium">VAT %</th>
                  <th scope="col" className="py-1 text-right font-medium">Cost</th>
                </tr>
              </thead>
              <tbody>
                {v.lines.map((l) => (
                  <tr key={`${l.name}-${l.quantity}`} className="border-b border-rule">
                    <td className="py-1">{l.name}</td>
                    <td className="py-1 text-right">{l.quantity}</td>
                    <td className="py-1 text-right">{money(l.unitGross)}</td>
                    <td className="py-1 text-right">{money(l.gross)}</td>
                    <td className="py-1 text-right">{l.vatRatePercent}</td>
                    <td className="py-1 text-right">{l.cost ? money(l.cost) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </section>
      </div>

      <EventActions eventId={e.id} status={e.status} />
      {quotable.has(e.status) && <QuoteBuilder event={e} />}
    </div>
  )
}
