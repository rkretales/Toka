import { Navigate } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useRestaurant } from '../guest/booking/bookingApi'
import { useDocumentTitle } from '../app/useDocumentTitle'
import { useVisitStarted } from '../app/useFocusOnNavigate'
import { staffProblem } from './ui/problems'
import { useSignIn, useStaffMember, type StaffRole } from './auth'

const demoRoles: { role: StaffRole; description: string }[] = [
  { role: 'Manager', description: 'Everything: menu, costing, dashboards, settings.' },
  { role: 'Host', description: 'Bookings, floor plan, waitlist and guests. No money figures.' },
  { role: 'Kitchen', description: 'Kitchen screen and sold-out dishes.' },
]

export function SignInPage() {
  useDocumentTitle('Sign in · Tōka staff')
  useVisitStarted()
  const me = useStaffMember()
  const signIn = useSignIn()
  const demo = useRestaurant().data?.demo === true
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const errorId = useId()

  if (me.data) return <Navigate to="/staff" />

  const submit = (event: FormEvent) => {
    event.preventDefault()
    signIn.mutate({ email, password })
  }

  const error = signIn.isError ? staffProblem(signIn.error, 'Sign-in failed. Please try again.') : null

  return (
    <div data-region="staff" className="min-h-dvh bg-paper text-s-base text-ink">
      <main className="mx-auto grid max-w-4xl gap-12 px-6 py-16 md:grid-cols-2">
        <section aria-labelledby="sign-in-title">
          <p className="text-s-xs tracking-wide text-muted">Tōka staff</p>
          <h1 id="sign-in-title" className="mt-1 text-s-2xl font-semibold">
            Staff sign-in
          </h1>
          <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
            <div>
              <label htmlFor="email" className="block font-medium">
                Email address
              </label>
              <input
                id="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-describedby={error ? errorId : undefined}
                className="mt-1 h-9 w-full rounded-sm border border-rule bg-paper px-2"
              />
            </div>
            <div>
              <label htmlFor="password" className="block font-medium">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-describedby={error ? errorId : undefined}
                className="mt-1 h-9 w-full rounded-sm border border-rule bg-paper px-2"
              />
            </div>
            {error && (
              <p id={errorId} role="alert" className="flex items-start gap-2 text-error">
                <CircleAlert size={18} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0" />
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={signIn.isPending}
              className="h-9 rounded-sm bg-ink px-4 font-medium text-paper hover:opacity-90 disabled:opacity-60"
            >
              Sign in
            </button>
          </form>
        </section>

        {demo && (
        <section aria-labelledby="demo-title" className="md:border-l md:border-rule md:pl-12">
          <h2 id="demo-title" className="text-s-lg font-semibold">
            Demo accounts
          </h2>
          <p className="mt-2 text-muted">Sign in without a password to see what each role can do.</p>
          <ul className="mt-6 space-y-3">
            {demoRoles.map(({ role, description }) => (
              <li key={role}>
                <button
                  type="button"
                  disabled={signIn.isPending}
                  onClick={() => signIn.mutate({ demoRole: role })}
                  className="w-full rounded-sm border border-rule px-3 py-2 text-left hover:bg-surface disabled:opacity-60"
                >
                  <span className="block font-medium">Sign in as {role}</span>
                  <span className="block text-s-xs text-muted">{description}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        )}
      </main>
    </div>
  )
}
