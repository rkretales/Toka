import { useMutation } from '@tanstack/react-query'
import { Link, useLocation } from '@tanstack/react-router'
import { useId, useState, type FormEvent } from 'react'
import { FormAlert } from '../ui/fields'
import { staffProblem } from '../ui/problems'
import { api, fieldErrorsOf } from '../../app/api'

/**
 * Where an invitation link lands: the new User chooses their own password, once. The email and
 * token arrive in the URL fragment, which the browser never sends to a server.
 */
export function SetPasswordPage() {
  const fragment = new URLSearchParams(useLocation({ select: (location) => location.hash }))
  const email = fragment.get('email') ?? ''
  const token = fragment.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [mismatch, setMismatch] = useState(false)
  const set = useMutation({ mutationFn: () => api<void>('/api/staff/set-password', { method: 'POST', body: { email, token, password } }) })
  const errors = fieldErrorsOf(set.error)
  const repeatId = useId()
  const passwordId = useId()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setMismatch(password !== repeat)
    if (password === repeat) set.mutate()
  }

  return (
    <div data-region="staff" className="min-h-dvh bg-paper text-s-base text-ink">
      <main className="mx-auto max-w-md px-6 py-16">
        <p className="text-s-xs tracking-wide text-muted">Tōka staff</p>
        <h1 className="mt-1 text-s-2xl font-semibold">Choose a password</h1>
        {set.isSuccess ? (
          <p role="status" className="mt-6">
            Your password is set.{' '}
            <Link to="/staff/sign-in" className="underline underline-offset-2">
              Sign in
            </Link>
          </p>
        ) : (
          <form onSubmit={submit} noValidate className="mt-6 space-y-4">
            <p className="text-muted">
              For <span className="text-ink">{email}</span>. At least 12 characters.
            </p>
            <div>
              <label htmlFor={passwordId} className="block font-medium">
                New password
              </label>
              <input
                id={passwordId}
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? `${passwordId}-error` : undefined}
                className="mt-1 h-9 w-full rounded-sm border border-field-edge bg-paper px-2 aria-invalid:border-error"
              />
              {errors.password && (
                <p id={`${passwordId}-error`} className="mt-1 text-s-xs text-error">
                  {errors.password.join(' ')}
                </p>
              )}
            </div>
            <div>
              <label htmlFor={repeatId} className="block font-medium">
                Repeat it
              </label>
              <input
                id={repeatId}
                type="password"
                autoComplete="new-password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                aria-invalid={mismatch ? true : undefined}
                aria-describedby={mismatch ? `${repeatId}-error` : undefined}
                className="mt-1 h-9 w-full rounded-sm border border-field-edge bg-paper px-2 aria-invalid:border-error"
              />
              {mismatch && (
                <p id={`${repeatId}-error`} className="mt-1 text-s-xs text-error">
                  The two passwords differ.
                </p>
              )}
            </div>
            {set.isError && !errors.password && (
              <FormAlert>{staffProblem(set.error, 'The password could not be set.')}</FormAlert>
            )}
            <button type="submit" disabled={set.isPending} className="h-9 rounded-sm bg-ink px-4 font-medium text-paper disabled:opacity-60">
              Set password
            </button>
          </form>
        )}
      </main>
    </div>
  )
}
