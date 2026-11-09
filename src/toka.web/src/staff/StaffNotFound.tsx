import { Link } from '@tanstack/react-router'
import { useDocumentTitle } from '../app/useDocumentTitle'

/** A staff address that leads nowhere: shown inside the staff frame, with the way back to Today. */
export function StaffNotFound() {
  useDocumentTitle('Not found · Tōka staff')
  return (
    <section aria-labelledby="staff-not-found" className="space-y-2">
      <h1 id="staff-not-found" className="text-s-xl font-semibold">
        No such screen
      </h1>
      <p className="text-muted">The address may be old or mistyped.</p>
      <Link to="/staff" className="inline-block font-medium underline underline-offset-2">
        Go to Today
      </Link>
    </section>
  )
}
