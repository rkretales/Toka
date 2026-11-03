import { Link } from '@tanstack/react-router'
import { formatMoney } from '../../app/format'
import { statusLabels, useCateringEvents } from './cateringAdminApi'

/** The catering pipeline: every Event by date, with where it stands and what has been paid. */
export function CateringListPage() {
  const events = useCateringEvents()

  return (
    <section aria-labelledby="catering-title" className="space-y-4">
      <h1 id="catering-title" className="text-s-xl font-semibold">
        Catering
      </h1>
      {events.isError && <p role="alert">Catering events could not be loaded.</p>}
      <table aria-label="Catering events" className="tabular w-full border-collapse text-left">
        <thead className="border-b border-rule text-s-xs text-muted">
          <tr>
            <th scope="col" className="py-1 font-medium">Reference</th>
            <th scope="col" className="py-1 font-medium">Date</th>
            <th scope="col" className="py-1 font-medium">Client</th>
            <th scope="col" className="py-1 text-right font-medium">Guests</th>
            <th scope="col" className="py-1 pl-4 font-medium">Status</th>
            <th scope="col" className="py-1 text-right font-medium">Quote</th>
            <th scope="col" className="py-1 text-right font-medium">Paid</th>
            <th scope="col" className="py-1 pl-4 font-medium">Balance due</th>
          </tr>
        </thead>
        <tbody>
          {(events.data ?? []).map((e) => (
            <tr key={e.id} className="h-9 border-b border-rule">
              <td className="py-1">
                <Link to="/staff/catering/$eventId" params={{ eventId: e.id }} className="font-medium underline-offset-2 hover:underline">
                  {e.reference}
                </Link>
              </td>
              <td className="py-1">
                {e.eventDate} {e.startTime}
              </td>
              <td className="py-1">{e.guestName}</td>
              <td className="py-1 text-right">{e.guests}</td>
              <td className="py-1 pl-4">{statusLabels[e.status]}</td>
              <td className="py-1 text-right">{e.quoteTotal ? formatMoney(e.quoteTotal, 'en') : '—'}</td>
              <td className="py-1 text-right">{formatMoney(e.paid, 'en')}</td>
              <td className={`py-1 pl-4 ${e.balanceOverdue ? 'font-medium text-error' : 'text-muted'}`}>{e.status === 'confirmed' ? (e.balanceOverdue ? `Overdue since ${e.balanceDueOn}` : e.balanceDueOn) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {events.data?.length === 0 && <p className="text-muted">No catering enquiries yet.</p>}
    </section>
  )
}
