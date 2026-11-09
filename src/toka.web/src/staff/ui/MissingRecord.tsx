import { Link } from '@tanstack/react-router'
import { useDocumentTitle } from '../../app/useDocumentTitle'

/** A guest or event address that finds nothing (an old link, a forgotten or anonymised record): says so and leads back. */
export function MissingRecord({ what, back }: { what: 'guest' | 'event'; back: { to: '/staff/guests' | '/staff/catering'; label: string } }) {
  useDocumentTitle(`No such ${what} · Tōka staff`)
  return (
    <section aria-labelledby="missing-record" className="space-y-2">
      <h1 id="missing-record" className="text-s-xl font-semibold">
        {`No such ${what}`}
      </h1>
      <p className="text-muted">{`The link may be old, or the ${what} may have been removed.`}</p>
      <Link to={back.to} className="inline-block font-medium underline underline-offset-2">
        {back.label}
      </Link>
    </section>
  )
}
