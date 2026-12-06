import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { api } from '../../app/api'
import { useStaffMember } from '../auth'

type Scenario = { group: string; title: string; detail: string; reference: string; path: string }

const groups: { name: string; intro: string }[] = [
  { name: "Today's service", intro: 'A dinner in full swing, even on a day Tōka is closed: try Arrived, Seat, No-show and closing a bill on the floor.' },
  { name: 'Bookings', intro: 'Guest links for the next open day: change or cancel a booking, or pay or decline a deposit.' },
  { name: 'Orders', intro: 'One order in each status: move them along on the kitchen screen, or follow one as the guest.' },
  { name: 'Catering', intro: 'One event in each status: send a quote, accept it as the guest, pay the balance.' },
]

const screens: { to: '/staff/floor' | '/staff/kitchen' | '/staff/orders' | '/staff/catering' | '/staff/reports'; label: string }[] = [
  { to: '/staff/floor', label: 'Floor' },
  { to: '/staff/kitchen', label: 'Kitchen' },
  { to: '/staff/orders', label: 'Orders' },
  { to: '/staff/catering', label: 'Catering' },
  { to: '/staff/reports', label: 'Reports' },
]

const guestAction = (path: string) => (path.startsWith('/pay/') ? 'Pay as guest' : 'Open as guest')

/**
 * Demo only: everything there is to try by hand, with the guest links that otherwise arrive by
 * email, and a reset that puts the test data back as it started.
 */
export function TestingPage() {
  const queryClient = useQueryClient()
  const role = useStaffMember().data?.role
  const scenarios = useQuery({ queryKey: ['demo', 'scenarios'], queryFn: () => api<Scenario[]>('/api/staff/demo/scenarios'), staleTime: 0 })
  const [confirming, setConfirming] = useState(false)
  const reset = useMutation({
    mutationFn: () => api<Scenario[]>('/api/staff/demo/scenarios/reset', { method: 'POST' }),
    onSuccess: (fresh) => {
      queryClient.setQueryData(['demo', 'scenarios'], fresh)
      void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'demo' })
      setConfirming(false)
    },
  })

  return (
    <div className="max-w-5xl space-y-8">
      <header className="space-y-2">
        <h1 className="text-s-xl font-semibold">Testing</h1>
        <p className="max-w-prose text-muted">
          Test data for trying Tōka by hand, on top of six months of history. Guest links open the guest site in a new tab, as the guest would see it. Emails the app sends land in Mailpit. Every test reference starts with
          TEST.
        </p>
        {role === 'Manager' && (
          <p className="text-muted">
            Staff screens:{' '}
            {screens.map((screen, i) => (
              <span key={screen.to}>
                {i > 0 && ' · '}
                <Link to={screen.to} className="text-ink underline underline-offset-2">
                  {screen.label}
                </Link>
              </span>
            ))}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {confirming ? (
            <>
              <span>Put every test booking, order and event back as it started?</span>
              <button type="button" onClick={() => reset.mutate()} disabled={reset.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper disabled:opacity-60">
                {reset.isPending ? 'Resetting…' : 'Reset test data'}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="h-8 rounded-sm border border-field-edge px-3">
                Keep it
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="h-8 rounded-sm border border-field-edge px-3">
              Reset test data…
            </button>
          )}
          {reset.isSuccess && <span role="status">Test data reset.</span>}
          {reset.isError && <span role="alert" className="text-error">The reset did not go through.</span>}
        </div>
      </header>

      {scenarios.isPending && (
        <p className="text-muted" aria-busy="true">
          Loading…
        </p>
      )}
      {scenarios.isError && <p role="alert">The test data could not be loaded.</p>}

      {groups.map((group) => {
        const rows = (scenarios.data ?? []).filter((s) => s.group === group.name)
        if (rows.length === 0) return null
        return (
          <section key={group.name} aria-labelledby={`testing-${group.name}`} className="space-y-2">
            <h2 id={`testing-${group.name}`} className="text-s-lg font-semibold">
              {group.name}
            </h2>
            <p className="max-w-prose text-muted">{group.intro}</p>
            <table aria-label={group.name} className="w-full border-collapse text-left">
              <thead className="border-b border-rule text-s-xs text-muted">
                <tr>
                  <th scope="col" className="py-1 font-medium">Reference</th>
                  <th scope="col" className="py-1 font-medium">Scenario</th>
                  <th scope="col" className="py-1 font-medium">Guest</th>
                  <th scope="col" className="py-1">
                    <span className="sr-only">Link</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.reference} className="h-10 border-b border-rule">
                    <td className="tabular py-1 font-medium">{s.reference}</td>
                    <td className="py-1">{s.title}</td>
                    <td className="py-1 text-muted">{s.detail}</td>
                    <td className="py-1 text-right">
                      {s.path.startsWith('/staff/') ? (
                        <a href={s.path} className="underline underline-offset-2">
                          Open in staff app
                        </a>
                      ) : (
                        <a
                          href={s.path}
                          target="_blank"
                          rel="noopener"
                          aria-label={`${guestAction(s.path)} for ${s.reference} (opens in a new tab)`}
                          className="underline underline-offset-2"
                        >
                          {guestAction(s.path)}
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )
      })}
    </div>
  )
}
