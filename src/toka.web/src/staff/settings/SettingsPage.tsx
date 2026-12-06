import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, Trash2 } from 'lucide-react'
import { Fragment, useId, useRef, useState, type FormEvent } from 'react'
import { api, ApiProblem, fieldErrorsOf } from '../../app/api'
import { formatDate } from '../../app/dates'
import { useStaffSettings, type StaffSettings } from '../settingsApi'
import { focusFirstInvalid, staffProblem } from '../ui/problems'
import { ActionAlert, SavedNote } from '../ui/ActionAlert'
import { DateInput, FormAlert, SelectField, TextField } from '../ui/fields'
import { focusSoon } from '../ui/focusSoon'

type Closure = { id: string; date: string; service: 'Lunch' | 'Dinner' | null; reason: string }

// Three-letter months, as every other staff date: "24 Dec 2026", "17 Sep 2026".
const longDate = (iso: string) => formatDate(iso, 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** A number typed into a field, read with a comma or a point; NaN when empty. */
const numberIn = (text: string) => (text.trim() === '' ? Number.NaN : Number(text.trim().replace(',', '.')))
const within = (text: string, low: number, high: number) => {
  const value = numberIn(text)
  return Number.isFinite(value) && value >= low && value <= high
}

/** The Manager's settings: the restaurant's own details, VAT rates and the days or services it is closed. */
export function SettingsPage() {
  const settings = useStaffSettings()
  // What was just saved, said once where the user is; each section keeps focus on its own button.
  const [saved, setSaved] = useState('')
  return (
    <div className="space-y-8">
      <h1 className="text-s-xl font-semibold">Settings</h1>
      {settings.isError && <p role="alert">Settings could not be loaded.</p>}
      {settings.data && (
        <>
          <DetailsForm settings={settings.data} onSaved={setSaved} />
          <VatTable settings={settings.data} onSaved={setSaved} />
        </>
      )}
      <Closures onSaved={setSaved} />
      <SavedNote message={saved} onDismiss={() => setSaved('')} />
    </div>
  )
}

function useSaveSettings<T>(fn: (body: T) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => queryClient.invalidateQueries({ queryKey: ['staff', 'settings'] }) })
}

function DetailsForm({ settings, onSaved }: { settings: StaffSettings; onSaved: (message: string) => void }) {
  const [form, setForm] = useState({ name: settings.name, timeZone: settings.timeZone, food: String(settings.foodTargetPercent), drink: String(settings.drinkTargetPercent) })
  const save = useSaveSettings((body: { name: string; timeZone: string; foodTargetPercent: number; drinkTargetPercent: number }) => api<void>('/api/staff/settings', { method: 'PUT', body }))
  // Checked here before sending, as every staff form is; the server's own field errors land on the same fields.
  const [tried, setTried] = useState(false)
  const check = () => {
    const found: Record<string, string[]> = {}
    if (form.name.trim() === '') found.name = ["Enter the restaurant's name."]
    if (form.timeZone.trim() === '') found.timeZone = ['Enter a time zone, such as Europe/Amsterdam.']
    if (!within(form.food, 1, 100)) found.foodTargetPercent = ['Enter a target from 1 to 100%.']
    if (!within(form.drink, 1, 100)) found.drinkTargetPercent = ['Enter a target from 1 to 100%.']
    return found
  }
  const clientErrors = tried ? check() : {}
  const errors: Record<string, string[] | undefined> = { ...fieldErrorsOf(save.error), ...clientErrors }
  // A refusal no field is to blame for (or a fault) is said in the form, with its reason.
  const serverProblem = save.isError && !(save.error instanceof ApiProblem && Object.keys(save.error.errors).length > 0) ? staffProblem(save.error, 'The settings could not be saved.') : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (Object.keys(check()).length > 0) {
      focusFirstInvalid(e.currentTarget as HTMLFormElement)
      return
    }
    if (save.isPending) return
    save.mutate(
      { name: form.name.trim(), timeZone: form.timeZone.trim(), foodTargetPercent: numberIn(form.food), drinkTargetPercent: numberIn(form.drink) },
      { onSuccess: () => onSaved('Restaurant details saved.') },
    )
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Restaurant" className="max-w-2xl space-y-3">
      <h2 className="text-s-base font-semibold">Restaurant</h2>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} errors={errors.name} />
        <TextField label="Time zone" value={form.timeZone} onChange={(e) => setForm({ ...form, timeZone: e.target.value })} errors={errors.timeZone} hint="An IANA zone, such as Europe/Amsterdam." />
        <TextField label="Food cost target (%)" type="number" min={1} max={100} step="0.5" value={form.food} onChange={(e) => setForm({ ...form, food: e.target.value })} errors={errors.foodTargetPercent} />
        <TextField label="Drink cost target (%)" type="number" min={1} max={100} step="0.5" value={form.drink} onChange={(e) => setForm({ ...form, drink: e.target.value })} errors={errors.drinkTargetPercent} />
      </div>
      <p className="text-s-xs text-muted">Prices are in {settings.currency}. The currency is fixed once the menu has prices.</p>
      {Object.keys(clientErrors).length > 0 ? <FormAlert>Check the highlighted fields.</FormAlert> : serverProblem && <FormAlert>{serverProblem}</FormAlert>}
      {/* Busy, not disabled, while saving: focus stays on the button, where the saved note leaves the user. */}
      <button type="submit" aria-disabled={save.isPending || undefined} className="h-8 rounded-sm bg-ink px-3 text-s-xs font-medium text-paper aria-disabled:opacity-60">
        Save restaurant details
      </button>
    </form>
  )
}

function VatTable({ settings, onSaved }: { settings: StaffSettings; onSaved: (message: string) => void }) {
  return (
    <section className="max-w-2xl space-y-2">
      <h2 className="text-s-base font-semibold">VAT</h2>
      <p className="text-s-xs text-muted">A new rate applies to sales from now on; sold lines keep the rate they were sold at.</p>
      <table aria-label="VAT categories" className="tabular w-full border-collapse text-left text-s-base">
        <thead className="border-b border-rule text-s-xs text-muted">
          <tr>
            <th scope="col" className="py-1 font-medium">Category</th>
            <th scope="col" className="py-1 pl-3 text-right font-medium">Rate</th>
            <th scope="col" className="py-1">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {settings.vatCategories.map((c) => (
            <VatRow key={c.code} category={c} onSaved={onSaved} />
          ))}
        </tbody>
      </table>
    </section>
  )
}

function VatRow({ category, onSaved }: { category: StaffSettings['vatCategories'][number]; onSaved: (message: string) => void }) {
  const [rate, setRate] = useState(String(category.ratePercent))
  const [tried, setTried] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const messageId = useId()
  const save = useSaveSettings((body: { name: string; ratePercent: number }) => api<void>(`/api/staff/settings/vat-categories/${category.code}`, { method: 'PUT', body }))
  // Checked before sending: an empty field is not a 0% rate.
  const invalid = tried && !within(rate, 0, 100)

  const submit = () => {
    setTried(true)
    if (!within(rate, 0, 100)) {
      field.current?.focus()
      return
    }
    if (save.isPending) return
    const percent = numberIn(rate)
    save.mutate({ name: category.name, ratePercent: percent }, { onSuccess: () => onSaved(`${category.name} VAT is now ${percent}%.`) })
  }

  return (
    <Fragment>
      <tr className={invalid ? '' : 'border-b border-rule'}>
        <td className="py-1">{category.name}</td>
        <td className="py-1 pl-3 text-right whitespace-nowrap">
          <input
            ref={field}
            aria-label={`${category.name} rate (%)`}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? messageId : undefined}
            type="number"
            min={0}
            max={100}
            step="0.1"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit()
            }}
            className="tabular h-8 w-20 rounded-sm border border-field-edge bg-paper px-2 text-right aria-invalid:border-error"
          />
          {/* The unit, shown; the field's name already says it. */}
          <span aria-hidden="true" className="ml-1.5 text-muted">
            %
          </span>
        </td>
        <td className="py-1 pl-3 text-right whitespace-nowrap">
          {/* The row names the category, so the button only needs to say Save; its full name keeps the category for screen readers. Busy, not disabled, so focus stays on it. */}
          <button type="button" onClick={submit} aria-disabled={save.isPending || undefined} className="h-8 rounded-sm border border-field-edge px-2 text-s-xs hover:bg-surface aria-disabled:opacity-60">
            Save{' '}
            <span className="sr-only">{category.name}</span>
          </button>
          <ActionAlert error={save.error} subject={`${category.name} VAT`} onDismiss={() => save.reset()} />
        </td>
      </tr>
      {invalid && (
        // The field's own message, on a line of its own under the row, so the columns keep their width.
        <tr className="border-b border-rule">
          <td colSpan={3} className="pb-2">
            <p id={messageId} className="flex items-start justify-end gap-1 text-s-xs text-error">
              <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="mt-px shrink-0" />
              Enter a rate from 0 to 100.
            </p>
          </td>
        </tr>
      )}
    </Fragment>
  )
}

function Closures({ onSaved }: { onSaved: (message: string) => void }) {
  const queryClient = useQueryClient()
  const headingId = useId()
  const closures = useQuery({ queryKey: ['staff', 'closures'], queryFn: () => api<Closure[]>('/api/staff/closures') })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['staff', 'closures'] })
  const add = useMutation({ mutationFn: (body: Omit<Closure, 'id'>) => api<Closure>('/api/staff/closures', { method: 'POST', body }), onSuccess: refresh })
  const remove = useMutation({ mutationFn: (closure: Closure) => api<void>(`/api/staff/closures/${closure.id}`, { method: 'DELETE' }), onSuccess: refresh })
  const [form, setForm] = useState({ date: '', service: '', reason: '' })
  const [noDate, setNoDate] = useState(false)
  const errors = { ...fieldErrorsOf(add.error), ...(noDate && !form.date ? { date: ['Choose the date of the closure.'] } : {}) }
  const list = closures.data ?? []

  const submit = (e: FormEvent) => {
    e.preventDefault()
    // The button stays live; without a date it says so under the field.
    if (!form.date) {
      setNoDate(true)
      // The date's own message says what is missing; focus goes to it.
      requestAnimationFrame(() => document.querySelector<HTMLElement>('form[aria-label="Add a closure"] [aria-invalid="true"]')?.focus())
      return
    }
    if (add.isPending) return
    const date = form.date
    add.mutate(
      { date, service: (form.service || null) as Closure['service'], reason: form.reason },
      {
        onSuccess: () => {
          setForm({ date: '', service: '', reason: '' })
          onSaved(`Closure on ${longDate(date)} added.`)
        },
      },
    )
  }

  const removeAt = (index: number) => {
    if (remove.isPending) return
    const closure = list[index]
    // Once its row has gone, focus moves to the row that takes its place (or the one above, or the heading).
    const next = list[index + 1] ?? list[index - 1]
    remove.mutate(closure, {
      onSuccess: () => {
        onSaved(`Closure on ${longDate(closure.date)} removed.`)
        focusSoon(next ? `remove-closure-${next.id}` : headingId)
      },
    })
  }

  return (
    <section className="max-w-2xl space-y-3">
      <h2 id={headingId} tabIndex={-1} className="text-s-base font-semibold focus:outline-hidden">
        Closures
      </h2>
      <p className="text-s-xs text-muted">No bookings are taken on a closed day or service; a closed day or dinner also stops delivery and takeaway.</p>
      <table aria-label="Closures" className="tabular w-full border-collapse text-left text-s-base">
        <thead className="border-b border-rule text-s-xs text-muted">
          <tr>
            <th scope="col" className="py-1 font-medium">Date</th>
            <th scope="col" className="py-1 font-medium">Closed</th>
            <th scope="col" className="py-1 font-medium">Reason</th>
            <th scope="col" className="py-1">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {list.map((c, index) => (
            <tr key={c.id} className="border-b border-rule">
              <td className="py-1 whitespace-nowrap">{longDate(c.date)}</td>
              <td className="py-1">{c.service ?? 'All day'}</td>
              <td className="py-1">{c.reason || '—'}</td>
              <td className="py-1 text-right">
                <button
                  type="button"
                  id={`remove-closure-${c.id}`}
                  aria-label={`Remove the closure on ${longDate(c.date)}`}
                  aria-disabled={(remove.isPending && remove.variables?.id === c.id) || undefined}
                  onClick={() => removeAt(index)}
                  className="grid size-8 place-items-center rounded-sm border border-field-edge hover:bg-surface aria-disabled:opacity-60"
                >
                  <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {closures.data?.length === 0 && <p className="text-muted">No closures planned.</p>}
      <ActionAlert error={remove.error} subject={remove.variables ? `Remove the closure on ${longDate(remove.variables.date)}` : 'Remove the closure'} onDismiss={() => remove.reset()} />

      {/* One row from sm up; on a phone the date and service share a row, then the reason, then the button. */}
      <form onSubmit={submit} noValidate aria-label="Add a closure" className="grid grid-cols-2 items-start gap-2 sm:grid-cols-[9rem_9rem_minmax(0,1fr)_auto]">
        <DateInput label="Date" value={form.date} onChange={(date) => setForm({ ...form, date })} errors={errors.date} />
        <SelectField label="Closed for" value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })}>
          <option value="">All day</option>
          <option value="Lunch">Lunch</option>
          <option value="Dinner">Dinner</option>
        </SelectField>
        <div className="col-span-2 sm:col-span-1">
          <TextField label="Reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
        </div>
        <button type="submit" aria-disabled={add.isPending || undefined} className="h-8 justify-self-start rounded-sm bg-ink px-3 text-s-xs font-medium text-paper aria-disabled:opacity-60">
          Add closure
        </button>
      </form>
      {add.isError && !Object.keys(fieldErrorsOf(add.error)).length && <FormAlert>{staffProblem(add.error, 'The closure could not be added.')}</FormAlert>}
    </section>
  )
}
