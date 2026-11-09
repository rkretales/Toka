import { Link } from '@tanstack/react-router'
import type { StaffRole } from './auth'

const roleNames: Record<StaffRole, string> = { Manager: 'managers', Host: 'hosts', Kitchen: 'kitchen staff' }

/**
 * A screen the signed-in role may not open, reached by its address: said plainly in the staff
 * frame, instead of the screen failing to load what the API will not give this role.
 */
export function NotForRole({ screen, roles }: { screen: string; roles: StaffRole[] }) {
  return (
    <section aria-labelledby="not-for-role" className="space-y-2">
      <h1 id="not-for-role" className="text-s-xl font-semibold">
        {screen} is not open to your role
      </h1>
      <p className="text-muted">
        {screen} is for {roles.map((r) => roleNames[r]).join(' and ')}. Ask a manager if you need it.
      </p>
      <Link to="/staff" className="inline-block font-medium underline underline-offset-2">
        Go to Today
      </Link>
    </section>
  )
}
