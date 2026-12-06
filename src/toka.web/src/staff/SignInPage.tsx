import { Link, Navigate } from '@tanstack/react-router'
import { ArrowLeft, ArrowRight, ChefHat, CircleAlert, ConciergeBell, ShieldCheck, type LucideIcon } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useRestaurant } from '../guest/booking/bookingApi'
import { ThemeToggle } from '../app/ThemeToggle'
import { useDocumentTitle } from '../app/useDocumentTitle'
import { useVisitStarted } from '../app/useFocusOnNavigate'
import { staffProblem } from './ui/problems'
import { useSignIn, useStaffMember, type StaffRole } from './auth'

const demoRoles: { role: StaffRole; icon: LucideIcon; description: string; scope: string }[] = [
  { role: 'Manager', icon: ShieldCheck, description: 'Everything: menu, costing, dashboards, settings.', scope: 'All screens' },
  { role: 'Host', icon: ConciergeBell, description: 'Bookings, floor plan, waitlist and guests. No money figures.', scope: 'Today · Floor · Guests' },
  { role: 'Kitchen', icon: ChefHat, description: 'Kitchen screen and sold-out dishes.', scope: 'Today · Kitchen · Sold out' },
]

const field = 'mt-1.5 h-11 w-full rounded-sm border border-field-edge bg-paper px-3 transition-colors duration-150 ease-[var(--ease-out)] placeholder:text-muted hover:border-muted'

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
    // The door between the two regions: the guest site's paper and seal, the staff app's type.
    <div data-region="staff" className="flex min-h-dvh items-center justify-center bg-paper px-4 py-10 text-s-base text-ink">
      <main className={`w-full overflow-hidden rounded-md border border-rule bg-raised shadow-card ${demo ? 'max-w-4xl' : 'max-w-md'}`}>
        <header className="flex items-center justify-between gap-4 border-b border-rule px-6 py-4 sm:px-8">
          <p className="flex items-baseline gap-2.5 font-serif text-s-xl leading-none font-medium">
            <span aria-hidden="true" className="size-2.5 self-center bg-shu" />
            Tōka
            <span lang="ja" className="text-s-lg font-normal text-muted">
              灯花
            </span>
          </p>
          <div className="flex items-center gap-3">
            <Link to="/" className="inline-flex min-h-8 items-center gap-1.5 text-s-xs text-muted underline-offset-4 hover:text-ink hover:underline">
              <ArrowLeft size={14} strokeWidth={1.5} aria-hidden="true" />
              Guest site
            </Link>
            <ThemeToggle labels={{ toLight: 'Use light theme', toDark: 'Use dark theme' }} />
          </div>
        </header>
        <div className={demo ? 'grid md:grid-cols-2' : undefined}>
          {/* A column: beside the demo accounts the note at its foot closes on their last line, so no empty band is left under the form. */}
          <section aria-labelledby="sign-in-title" className="flex flex-col px-6 py-8 sm:px-8 sm:py-10">
            <p className="text-s-xs text-muted">Tōka staff</p>
            <h1 id="sign-in-title" className="mt-1 text-s-2xl font-semibold">
              Staff sign-in
            </h1>
            <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
              <div>
                <label htmlFor="email" className="block font-medium">
                  Email address
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="username"
                  placeholder="name@toka.test"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-describedby={error ? errorId : undefined}
                  className={field}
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
                  className={field}
                />
              </div>
              {error && (
                <p id={errorId} role="alert" className="flex items-start gap-2 rounded-sm border border-error bg-error-soft px-3 py-2">
                  <CircleAlert size={18} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0 text-error" />
                  {error}
                </p>
              )}
              {/* Shu here, as on the guest site: this is the house's door. Inside the app a primary button is ink. */}
              <button
                type="submit"
                disabled={signIn.isPending}
                className="h-11 w-full rounded-sm bg-shu px-4 font-medium text-shu-fg transition-opacity duration-150 ease-[var(--ease-out)] hover:opacity-90 disabled:opacity-60"
              >
                Sign in
              </button>
            </form>
            <div className="mt-auto pt-8">
              <p className="border-t border-rule pt-4 text-s-xs text-muted">No account yet? A manager invites you from Users, and the link in the invitation sets your password.</p>
            </div>
          </section>

          {demo && (
            <section aria-labelledby="demo-title" className="border-t border-rule bg-surface/50 px-6 py-8 sm:px-8 sm:py-10 md:border-t-0 md:border-l">
              <p className="text-s-xs text-muted">No password needed</p>
              <h2 id="demo-title" className="mt-1 text-s-lg font-semibold">
                Demo accounts
              </h2>
              <p className="mt-2 text-muted">Sign in without a password to see what each role can do.</p>
              <ul className="mt-6 space-y-3">
                {demoRoles.map(({ role, icon: Icon, description, scope }) => (
                  <li key={role}>
                    <button
                      type="button"
                      disabled={signIn.isPending}
                      aria-labelledby={`demo-${role}-name`}
                      aria-describedby={`demo-${role}-about`}
                      onClick={() => signIn.mutate({ demoRole: role })}
                      className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 rounded-sm border border-field-edge bg-raised px-3.5 py-3 text-left shadow-card transition-colors duration-150 ease-[var(--ease-out)] hover:border-ink disabled:opacity-60"
                    >
                      <span aria-hidden="true" className="grid size-10 place-items-center rounded-sm border border-rule bg-surface text-shu-ink">
                        <Icon size={20} strokeWidth={1.5} />
                      </span>
                      <span className="min-w-0">
                        <span id={`demo-${role}-name`} className="block font-medium">
                          Sign in as {role}
                        </span>
                        <span id={`demo-${role}-about`} className="block text-s-xs text-muted">
                          {description}
                        </span>
                        <span aria-hidden="true" className="mt-1 block text-s-xs font-medium">
                          {scope}
                        </span>
                      </span>
                      <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" className="text-muted transition-transform duration-150 ease-[var(--ease-out)] group-hover:translate-x-0.5 group-hover:text-ink" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
    </div>
  )
}
