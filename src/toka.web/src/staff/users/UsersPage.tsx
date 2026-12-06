import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { api, fieldErrorsOf } from '../../app/api'
import { useStaffMember, type StaffRole } from '../auth'
import { ActionAlert, SavedNote } from '../ui/ActionAlert'
import { focusFirstInvalid, staffProblem } from '../ui/problems'
import { FormAlert, SelectField, TextField } from '../ui/fields'

type StaffUser = { id: string; name: string; email: string; role: StaffRole; disabled: boolean; invited: boolean }

const roles: StaffRole[] = ['Manager', 'Host', 'Kitchen']

/** Below sm a row is a small grid: name and status, then the email, then the role and what can be done. */
const stackedRow = "max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1 max-sm:py-2 max-sm:[grid-template-areas:'name_status'_'email_email'_'role_actions']"

/** The Manager's staff list: who can sign in, as what, and inviting someone new. */
export function UsersPage() {
  const queryClient = useQueryClient()
  const me = useStaffMember().data
  const users = useQuery({ queryKey: ['staff', 'users'], queryFn: () => api<StaffUser[]>('/api/staff/users') })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['staff', 'users'] })
  const changeRole = useMutation({ mutationFn: ({ id, role }: { id: string; role: StaffRole }) => api<void>(`/api/staff/users/${id}/role`, { method: 'PUT', body: { role } }), onSettled: refresh })
  const setDisabled = useMutation({
    mutationFn: ({ id, disabled }: { id: string; disabled: boolean }) => api<void>(`/api/staff/users/${id}/${disabled ? 'disable' : 'enable'}`, { method: 'POST' }),
    onSettled: refresh,
  })
  const resend = useMutation({ mutationFn: (id: string) => api<void>(`/api/staff/users/${id}/invitation`, { method: 'POST' }) })
  const nameOf = (id: string | undefined) => users.data?.find((u) => u.id === id)?.name ?? 'this person'
  // Disabling signs someone out, so the row asks first; the id of the row asking, if any.
  const [confirmingDisable, setConfirmingDisable] = useState<string | null>(null)
  // Roles chosen but not yet saved, by user id.
  const [drafts, setDrafts] = useState<Record<string, StaffRole>>({})
  // What a row action just did, said politely where the user is.
  const [saved, setSaved] = useState('')
  const focusSoon = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus())

  return (
    <div className="space-y-8">
      <section aria-labelledby="users-title" className="max-w-4xl space-y-3">
        <h1 id="users-title" className="text-s-xl font-semibold">
          Users
        </h1>
        <p className="text-s-xs text-muted">A change of role or a disabled account takes effect within a minute, also for someone already signed in.</p>
        {/* A failed row action names the person, pinned where the user is (see ActionAlert). */}
        <ActionAlert error={changeRole.error} subject={`Role for ${nameOf(changeRole.variables?.id)}`} onDismiss={() => changeRole.reset()} />
        <ActionAlert
          error={setDisabled.error}
          subject={`${setDisabled.variables?.disabled ? 'Disable' : 'Restore'} ${nameOf(setDisabled.variables?.id)}`}
          onDismiss={() => setDisabled.reset()}
        />
        <ActionAlert error={resend.error} subject={`Invitation to ${nameOf(resend.variables)}`} onDismiss={() => resend.reset()} />
        <SavedNote message={saved} onDismiss={() => setSaved('')} />
        {/*
          * On a phone each row stacks into three lines (name and status, email, role and actions)
          * instead of five columns. The roles are spelled out because some browsers drop a table's
          * meaning once its rows are laid out as a grid.
          */}
        <table role="table" aria-label="Staff users" className="w-full border-collapse text-left">
          <thead role="rowgroup" className="border-b border-rule text-s-xs text-muted max-sm:sr-only">
            <tr role="row">
              <th role="columnheader" scope="col" className="py-1 font-medium">Name</th>
              <th role="columnheader" scope="col" className="py-1 font-medium">Email</th>
              <th role="columnheader" scope="col" className="py-1 font-medium">Role</th>
              <th role="columnheader" scope="col" className="py-1 font-medium">Status</th>
              <th role="columnheader" scope="col" className="py-1">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="max-sm:border-t max-sm:border-rule">
            {(users.data ?? []).map((u) => {
              const own = u.email === me?.email
              return (
                <tr key={u.id} role="row" className={`${stackedRow} border-b border-rule sm:h-10 ${u.disabled ? 'text-muted' : ''}`}>
                  <td role="cell" className="py-1 font-medium max-sm:[grid-area:name] max-sm:py-0">{u.name}</td>
                  <td role="cell" className="py-1 [overflow-wrap:anywhere] max-sm:[grid-area:email] max-sm:py-0">{u.email}</td>
                  <td role="cell" className="py-1 max-sm:[grid-area:role] max-sm:py-0">
                    {own ? (
                      u.role
                    ) : (
                      // Choosing a role is not yet changing it: arrow keys pass through the others on the way, so Save commits.
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <select
                          id={`role-${u.id}`}
                          aria-label={`Role for ${u.name}`}
                          value={drafts[u.id] ?? u.role}
                          onChange={(e) => setDrafts({ ...drafts, [u.id]: e.target.value as StaffRole })}
                          className="h-8 rounded-sm border border-field-edge bg-paper px-2"
                        >
                          {roles.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                        {drafts[u.id] !== undefined && drafts[u.id] !== u.role && (
                          <button
                            type="button"
                            aria-label={`Save role for ${u.name}`}
                            onClick={() => {
                              const role = drafts[u.id]
                              if (!role) return
                              // Saved, the button goes and focus returns to the role; refused, the choice and Save stay to try again.
                              changeRole.mutate(
                                { id: u.id, role },
                                {
                                  onSuccess: () => {
                                    setDrafts(({ [u.id]: _saved, ...rest }) => rest)
                                    setSaved(`${u.name}'s role is now ${role}.`)
                                    focusSoon(`role-${u.id}`)
                                  },
                                },
                              )
                            }}
                            className="h-8 rounded-sm border border-ink px-2 text-s-xs font-medium hover:bg-surface"
                          >
                            Save
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  <td role="cell" className="py-1 max-sm:[grid-area:status] max-sm:py-0 max-sm:text-right">
                    {own ? 'You' : u.disabled ? 'Disabled' : u.invited ? 'Invited' : 'Active'}
                  </td>
                  <td
                    role="cell"
                    className={`py-1 text-right max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:justify-end max-sm:gap-y-1 max-sm:py-0 ${confirmingDisable === u.id ? 'max-sm:col-span-2 max-sm:justify-start max-sm:text-left' : 'max-sm:[grid-area:actions]'}`}
                  >
                    {!own && u.invited && !u.disabled && (
                      <button type="button" onClick={() => resend.isPending || resend.mutate(u.id, { onSuccess: () => setSaved(`Invitation sent again to ${u.name}.`) })} className="mr-2 h-8 rounded-sm border border-field-edge px-2 text-s-xs">
                        Resend invitation to {u.name}
                      </button>
                    )}
                    {!own &&
                      (confirmingDisable === u.id ? (
                        <span role="group" aria-label={`Disable ${u.name}?`} className="inline-flex flex-wrap items-center justify-end gap-2">
                          <span id={`disable-question-${u.id}`} tabIndex={-1} className="text-s-xs font-medium focus:outline-hidden">
                            Sign {u.name} out and disable?
                          </span>
                          <button
                            type="button"
                            aria-label={`Yes, disable ${u.name}`}
                            onClick={() => {
                              setConfirmingDisable(null)
                              setDisabled.mutate({ id: u.id, disabled: true })
                              focusSoon(`disable-${u.id}`)
                            }}
                            className="h-8 rounded-sm border border-error px-2 text-s-xs text-error"
                          >
                            Yes, disable
                          </button>
                          <button
                            type="button"
                            aria-label={`Keep ${u.name}`}
                            onClick={() => {
                              setConfirmingDisable(null)
                              focusSoon(`disable-${u.id}`)
                            }}
                            className="h-8 rounded-sm px-2 text-s-xs underline"
                          >
                            Keep
                          </button>
                        </span>
                      ) : (
                        <button
                          id={`disable-${u.id}`}
                          type="button"
                          onClick={() => {
                            if (u.disabled) {
                              setDisabled.mutate({ id: u.id, disabled: false })
                              return
                            }
                            setConfirmingDisable(u.id)
                            focusSoon(`disable-question-${u.id}`)
                          }}
                          className={`h-8 rounded-sm px-2 text-s-xs ${u.disabled ? 'border border-field-edge' : 'text-muted underline'}`}
                        >
                          {u.disabled ? `Restore ${u.name}` : `Disable ${u.name}`}
                        </button>
                      ))}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {users.isError && <p role="alert">Users could not be loaded.</p>}
        {resend.isSuccess && <p role="status">A new invitation is on its way to {nameOf(resend.variables)}.</p>}
      </section>
      <InviteForm onInvited={refresh} />
    </div>
  )
}

function InviteForm({ onInvited }: { onInvited: () => void }) {
  const [form, setForm] = useState<{ name: string; email: string; role: StaffRole }>({ name: '', email: '', role: 'Host' })
  const invite = useMutation({ mutationFn: (body: typeof form) => api<{ id: string }>('/api/staff/users', { method: 'POST', body }), onSuccess: onInvited })
  // Checked here before sending, as every staff form is.
  const [tried, setTried] = useState(false)
  const check = (): Record<string, string[]> => {
    const found: Record<string, string[]> = {}
    if (form.name.trim() === '') found.name = ['Enter their name.']
    if (form.email.trim() === '') found.email = ['Enter their email address.']
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) found.email = ['Enter an email address like name@example.com.']
    return found
  }
  const clientErrors = tried ? check() : {}
  const errors = { ...fieldErrorsOf(invite.error), ...clientErrors }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    // A new attempt starts clean: no note left from the one before.
    invite.reset()
    setTried(true)
    if (Object.keys(check()).length > 0) {
      focusFirstInvalid(e.currentTarget as HTMLFormElement)
      return
    }
    invite.mutate(form, {
      onSuccess: () => {
        setForm({ name: '', email: '', role: form.role })
        setTried(false)
        // The button was disabled while sending, so focus goes to what happened.
        requestAnimationFrame(() => document.getElementById('invite-sent')?.focus())
      },
    })
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Invite a user" className="max-w-4xl space-y-3">
      <h2 className="text-s-base font-semibold">Invite a user</h2>
      <p className="text-s-xs text-muted">They get an email with a link to choose their own password; the link works once.</p>
      <div className="grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_9rem_auto]">
        <TextField label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} errors={errors.name} autoComplete="off" />
        <TextField label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} errors={errors.email} autoComplete="off" />
        <SelectField label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as StaffRole })}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </SelectField>
        <button type="submit" disabled={invite.isPending} className="h-8 justify-self-start rounded-sm bg-ink px-3 text-s-xs font-medium text-paper disabled:opacity-60">
          Send invitation
        </button>
      </div>
      {Object.keys(clientErrors).length > 0 ? (
        <FormAlert>Check the highlighted fields.</FormAlert>
      ) : (
        invite.isError && <FormAlert>{staffProblem(invite.error, 'The invitation could not be sent.')}</FormAlert>
      )}
      {invite.isSuccess && (
        <p id="invite-sent" role="status" tabIndex={-1} className="focus:outline-hidden">
          Invitation sent to {invite.variables.email}.
        </p>
      )}
    </form>
  )
}
