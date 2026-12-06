import { Link, useNavigate } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { api } from '../../app/api'
import { formatDate } from '../../app/dates'
import { formatMoney } from '../../app/format'
import { statusLabel, type FloorStatus } from '../floor/floorApi'
import { allergenLabel, allergenList } from '../menu/allergenLabels'
import { allergens } from '../../guest/menu/allergens'
import { useStaffMember } from '../auth'
import { useDocumentTitle } from '../../app/useDocumentTitle'
import { MissingRecord } from '../ui/MissingRecord'
import { FormAlert } from '../ui/fields'
import { staffProblem } from '../ui/problems'
import { ActionAlert, SavedNote } from '../ui/ActionAlert'
import { focusSoon } from '../ui/focusSoon'
import { firstCell, TableFrame } from '../ui/table'
import { tagLabels, useAnonymiseGuest, useGuest, useGuestSearch, useMergeGuest, useUpdateGuest, type GuestProfile } from './guestsApi'

/** One guest: what to remember when they arrive, their history, and (Managers) privacy requests. */

const areaNames: Record<string, string> = { 'dining-room': 'Dining room', counter: 'Counter', 'tatami-room': 'Tatami room' }

export function GuestProfilePage({ guestId }: { guestId: string }) {
  const guest = useGuest(guestId)
  useDocumentTitle(guest.isError ? null : guest.data ? `${guest.data.name} · Guests · Tōka staff` : 'Guests · Tōka staff')
  const isManager = useStaffMember().data?.role === 'Manager'
  const titleId = useId()

  if (guest.isPending) return <p className="text-muted">Loading guest…</p>
  if (guest.isError) return <MissingRecord what="guest" back={{ to: '/staff/guests', label: 'Back to the guest book' }} />
  const g = guest.data

  return (
    <section aria-labelledby={titleId} className="grid gap-6 xl:grid-cols-[1fr_22rem]">
      <div className="min-w-0 space-y-6">
        <header>
          <Link to="/staff/guests" className="text-s-xs text-muted underline-offset-2 hover:underline">
            ← Guests
          </Link>
          <h1 id={titleId} className="mt-1 text-s-xl font-semibold">
            {g.name}
          </h1>
          <p className="text-muted">
            {[g.email, g.phone, g.language === 'ja' ? 'Japanese' : 'English'].filter(Boolean).join(' · ')}
          </p>
          <ul aria-label="Tags" className="mt-2 flex flex-wrap gap-2 text-s-xs">
            {g.tags.map((t) => (
              <li key={t} className="rounded-sm border border-ink px-2 py-0.5 font-medium">
                {tagLabels[t] ?? t}
              </li>
            ))}
          </ul>
        </header>

        <dl className="grid grid-cols-[10rem_1fr] gap-y-2">
          <dt className="text-muted">Allergies</dt>
          <dd>
            {g.allergies.length > 0 ? (
              <span className="inline-flex items-center gap-1 font-medium">
                <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="text-error" />
                {`Allergy: ${allergenList(g.allergies)}`}
              </span>
            ) : (
              'None declared'
            )}
          </dd>
          <dt className="text-muted">No-shows</dt>
          <dd>{g.noShows === 1 ? '1 no-show' : `${g.noShows} no-shows`}</dd>
          {g.spend && (
            <>
              <dt className="text-muted">Spend (excl. VAT)</dt>
              <dd className="tabular">{formatMoney(g.spend, 'en')}</dd>
            </>
          )}
          <dt className="text-muted">Marketing</dt>
          <dd>{g.marketingConsentAt ? `Consented ${formatDate(g.marketingConsentAt.slice(0, 10), 'en-IE', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'No consent'}</dd>
        </dl>

        {/* On a phone the history scrolls sideways inside its frame, the date held at the left, rather than squeezing its columns together. */}
        <TableFrame>
        <table aria-label="Visits" className="tabular w-full min-w-[34rem] border-collapse text-left">
          <thead className="border-b border-rule text-s-xs text-muted">
            <tr>
              <th scope="col" className={`bg-paper py-1 pr-3 font-medium ${firstCell}`}>Date</th>
              <th scope="col" className="py-1 pr-3 font-medium">Reference</th>
              <th scope="col" className="py-1 pr-3 font-medium">Where</th>
              <th scope="col" className="py-1 text-right font-medium">Party</th>
              <th scope="col" className="py-1 pl-4 font-medium">Status</th>
              {g.spend && <th scope="col" className="py-1 text-right font-medium">Spend</th>}
            </tr>
          </thead>
          <tbody>
            {g.history.map((v) => (
              <tr key={v.reference} aria-label={`${v.date} ${v.reference}`} className="h-9 border-b border-rule bg-paper">
                <td className={`py-1 pr-3 whitespace-nowrap ${firstCell}`}>{`${formatDate(v.date, 'en-IE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${v.localTime}`}</td>
                <td className="py-1 pr-3 whitespace-nowrap">{v.reference}</td>
                <td className="py-1 pr-3 whitespace-nowrap">{areaNames[v.area] ?? v.area}</td>
                <td className="py-1 text-right">{v.partySize}</td>
                <td className="py-1 pl-4 whitespace-nowrap">{statusLabel[v.status as FloorStatus] ?? v.status}</td>
                {g.spend && <td className="py-1 pl-3 text-right whitespace-nowrap">{v.spend ? formatMoney(v.spend, 'en') : '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        </TableFrame>
      </div>

      <aside className="space-y-6">
        {/* Keyed on the guest only: a save that changes the tags keeps the form, and focus on its Save. */}
        <GuestEditor key={g.id} guest={g} />
        {isManager && <PrivacyActions guest={g} />}
      </aside>
    </section>
  )
}

function GuestEditor({ guest }: { guest: GuestProfile }) {
  const update = useUpdateGuest(guest.id)
  const [tags, setTags] = useState(guest.tags.filter((t) => t !== 'regular'))
  const [chosen, setChosen] = useState(guest.allergies)
  const [notes, setNotes] = useState(guest.notes)
  const [preferences, setPreferences] = useState(guest.preferences)
  const [saved, setSaved] = useState('')
  const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (update.isPending) return
    update.mutate({ tags, allergies: chosen, notes, preferences }, { onSuccess: () => setSaved(`Notes for ${guest.name} saved.`) })
  }

  return (
    <form aria-label="Guest notes" onSubmit={submit} className="space-y-3 border border-rule p-3">
      <fieldset>
        <legend className="font-medium">Tags</legend>
        {['vip', 'press'].map((t) => (
          <label key={t} className="mr-4 inline-flex min-h-6 items-center gap-2">
            <input type="checkbox" checked={tags.includes(t)} onChange={() => setTags(toggle(tags, t))} />
            {tagLabels[t]}
          </label>
        ))}
        <p className="text-s-xs text-muted">Regular is added automatically after five visits in a year.</p>
      </fieldset>
      <fieldset>
        <legend className="font-medium">Allergies</legend>
        <div className="mt-1 grid grid-cols-2 text-s-xs">
          {allergens.map((a) => (
            <label key={a} className="inline-flex min-h-6 items-center gap-2">
              <input type="checkbox" checked={chosen.includes(a)} onChange={() => setChosen(toggle(chosen, a))} />
              {allergenLabel(a)}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="block font-medium">Preferences</span>
        <input value={preferences} onChange={(e) => setPreferences(e.target.value)} className="mt-1 h-8 w-full rounded-sm border border-field-edge bg-paper px-2" />
      </label>
      <label className="block">
        <span className="block font-medium">Notes</span>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="mt-1 w-full rounded-sm border border-field-edge bg-paper px-2 py-1" />
      </label>
      {update.isError && <FormAlert>{staffProblem(update.error, 'The notes could not be saved.')}</FormAlert>}
      {/* Busy, not disabled, while saving: focus stays on Save, and the saved note says it went through. */}
      <button type="submit" aria-disabled={update.isPending || undefined} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 aria-disabled:opacity-60">
        Save
      </button>
      <SavedNote message={saved} onDismiss={() => setSaved('')} />
    </form>
  )
}

// Names the profile by its email too: several guests may share a name.
const mergeSubject = (into: { name: string; email: string | null } | undefined) =>
  !into ? 'Merge into the other profile' : into.email ? `Merge into ${into.name} (${into.email})` : `Merge into ${into.name}`

/** R30: the same person under two emails becomes one profile; everything moves to the one kept. */
function MergeDuplicate({ guest }: { guest: GuestProfile }) {
  const [search, setSearch] = useState('')
  const matches = useGuestSearch(search)
  const merge = useMergeGuest(guest.id)
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState<string | null>(null)
  const others = search.length >= 2 ? (matches.data ?? []).filter((m) => m.id !== guest.id).slice(0, 5) : []

  return (
    <div className="space-y-1">
      <label className="block text-s-xs">
        <span className="block font-medium">Merge this profile into another</span>
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find the profile to keep" className="mt-1 h-8 w-full rounded-sm border border-field-edge bg-paper px-2" />
      </label>
      <ActionAlert error={merge.error} subject={mergeSubject(others.find((m) => m.id === merge.variables))} onDismiss={() => merge.reset()} />
      <ul className="text-s-xs">
        {others.map((m) => (
          <li key={m.id} className="py-1">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {m.name} <span className="text-muted">{m.email}</span>
              </span>
              {/* Named with the email: two profiles can share a name, and that is why they are merged. */}
              <button
                id={`merge-${m.id}`}
                type="button"
                aria-label={`Merge into ${m.name}, ${m.email}`}
                onClick={() => {
                  setConfirming(m.id)
                  merge.reset()
                  focusSoon(`merge-question-${m.id}`)
                }}
                className="h-8 rounded-sm border border-field-edge px-2 max-sm:w-full"
              >
                Merge into {m.name}
              </button>
            </div>
            {/* Merging cannot be undone, so it asks first, under the profile chosen. */}
            {confirming === m.id && (
              <div role="group" aria-labelledby={`merge-question-${m.id}`} className="mt-1 space-y-2 border-l-2 border-error pl-3">
                <p id={`merge-question-${m.id}`} tabIndex={-1} className="text-s-base focus:outline-hidden">
                  Merge {guest.name} into {m.name} ({m.email})? Bookings, visits and notes move to that profile and this one goes. It cannot be undone.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!merge.isPending) merge.mutate(m.id, { onSuccess: () => void navigate({ to: '/staff/guests/$guestId', params: { guestId: m.id } }) })
                    }}
                    className="h-8 rounded-sm bg-ink px-3 text-paper"
                  >
                    Yes, merge
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirming(null)
                      merge.reset()
                      focusSoon(`merge-${m.id}`)
                    }}
                    className="h-8 rounded-sm border border-field-edge px-3"
                  >
                    Keep both
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

function PrivacyActions({ guest }: { guest: GuestProfile }) {
  const anonymise = useAnonymiseGuest(guest.id)
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const questionId = useId()
  const [exportError, setExportError] = useState<unknown>(null)
  const [exporting, setExporting] = useState<'idle' | 'busy' | 'done'>('idle')

  const download = async () => {
    if (exporting === 'busy') return
    setExportError(null)
    setExporting('busy')
    try {
      const data = await api<unknown>(`/api/staff/guests/${guest.id}/export`)
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `guest-${guest.id}.json`
      link.click()
      URL.revokeObjectURL(url)
      setExporting('done')
    } catch (error) {
      setExportError(error)
      setExporting('idle')
    }
  }

  return (
    <section aria-label="Privacy requests" className="space-y-2 border border-rule p-3">
      <h2 className="font-semibold">Privacy requests</h2>
      <p className="text-s-xs text-muted">For a guest who asks what we hold, or asks to be forgotten. Bills and totals are kept, as tax law requires.</p>
      <div className="flex flex-wrap gap-2">
        {/* Busy while it gathers the file (aria-disabled, so focus stays), then says it is done. */}
        <button type="button" aria-disabled={exporting === 'busy' || undefined} onClick={() => void download()} className="h-8 rounded-sm border border-field-edge px-3 hover:bg-surface aria-disabled:opacity-60">
          {exporting === 'busy' ? 'Exporting…' : 'Export data'}
        </button>
        <button
          id="anonymise"
          type="button"
          onClick={() => {
            setConfirming(true)
            focusSoon(questionId)
          }}
          className="h-8 rounded-sm px-3 text-error underline-offset-2 hover:underline"
        >
          Anonymise
        </button>
      </div>
      <p role="status" className="text-s-xs text-muted empty:hidden">
        {exporting === 'done' ? `Export downloaded: guest-${guest.id}.json` : ''}
      </p>
      {/* The question opens under its button, with focus on it; Keep goes back to Anonymise. */}
      {confirming && (
        <div role="group" aria-labelledby={questionId} className="space-y-2 border-l-2 border-error pl-3">
          <p id={questionId} tabIndex={-1} className="focus:outline-hidden">
            This removes {guest.name}&apos;s name, contact details, allergies and notes. It cannot be undone.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (!anonymise.isPending) anonymise.mutate(undefined, { onSuccess: () => void navigate({ to: '/staff/guests' }) })
              }}
              className="h-8 rounded-sm bg-ink px-3 text-paper"
            >
              Anonymise {guest.name}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false)
                anonymise.reset()
                focusSoon('anonymise')
              }}
              className="h-8 rounded-sm border border-field-edge px-3"
            >
              Keep
            </button>
          </div>
        </div>
      )}
      <MergeDuplicate guest={guest} />
      <ActionAlert error={anonymise.error} subject={`Anonymise ${guest.name}`} onDismiss={() => anonymise.reset()} />
      <ActionAlert error={exportError} subject={`Export data for ${guest.name}`} onDismiss={() => setExportError(null)} />
    </section>
  )
}
