import { Link } from '@tanstack/react-router'
import { formatMoney } from '../../app/format'
import { statusLabels, useCateringEvent } from './cateringAdminApi'
import { QuoteBuilder } from './QuoteBuilder'

const quotable = new Set(['enquiry', 'quoted', 'expired'])

/** One Catering Event: the enquiry, every Quote Version with its margin, and the next Version. */
export function CateringEventPage({ eventId }: { eventId: string }) {
  const event = useCateringEvent(eventId)
  if (event.isPending) return <p className="text-muted">Loading…</p>
  if (event.isError) return <p role="alert">This event could not be loaded.</p>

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
        <p className="text-muted">
          {statusLabels[e.status]} · {e.eventDate} {e.startTime} · {e.guests} guests
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <section aria-labelledby="enquiry-title" className="space-y-2">
          <h2 id="enquiry-title" className="text-s-base font-semibold">
            Enquiry
          </h2>
          <dl className="grid grid-cols-[7rem_1fr] gap-y-1 text-s-sm">
            <dt className="text-muted">Address</dt>
            <dd>{e.address}</dd>
            <dt className="text-muted">Email</dt>
            <dd>{e.guestEmail}</dd>
            <dt className="text-muted">Phone</dt>
            <dd>{e.guestPhone}</dd>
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
            <table key={v.number} aria-label={`Version ${v.number}`} className="tabular w-full border-collapse text-left text-s-sm">
              <caption className="pb-1 text-left text-s-xs text-muted">
                Version {v.number} · {v.guests} guests · sent {v.sentAt.slice(0, 10)} · {money(v.gross)} gross, {money(v.net)} net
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

      {quotable.has(e.status) && <QuoteBuilder event={e} />}
    </div>
  )
}
