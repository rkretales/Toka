import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { api, fieldErrorsOf } from '../../app/api'
import { useStaffSettings, type StaffSettings } from '../settingsApi'
import { staffProblem } from '../ui/problems'
import { DateInput, FormAlert, SelectField, TextField } from '../ui/fields'

type Closure = { id: string; date: string; service: 'Lunch' | 'Dinner' | null; reason: string }

const longDate = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${iso}T12:00:00`))

/** The Manager's settings: the restaurant's own details, VAT rates and the days or services it is closed. */
export function SettingsPage() {
  const settings = useStaffSettings()
  return (
    <div className="space-y-8">
      <h1 className="text-s-xl font-semibold">Settings</h1>
      {settings.isError && <p role="alert">Settings could not be loaded.</p>}
      {settings.data && (
        <>
          <DetailsForm settings={settings.data} />
          <VatTable settings={settings.data} />
        </>
      )}
      <Closures />
    </div>
  )
}

function useSaveSettings<T>(fn: (body: T) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => queryClient.invalidateQueries({ queryKey: ['staff', 'settings'] }) })
}

function DetailsForm({ settings }: { settings: StaffSettings }) {
  const [form, setForm] = useState({ name: settings.name, timeZone: settings.timeZone, food: String(settings.foodTargetPercent), drink: String(settings.drinkTargetPercent) })
  const save = useSaveSettings((body: { name: string; timeZone: string; foodTargetPercent: number; drinkTargetPercent: number }) => api<void>('/api/staff/settings', { method: 'PUT', body }))
  const errors = fieldErrorsOf(save.error)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate({ name: form.name, timeZone: form.timeZone, foodTargetPercent: Number(form.food), drinkTargetPercent: Number(form.drink) })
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
      {save.isError && <FormAlert>{staffProblem(save.error, 'The settings could not be saved.')}</FormAlert>}
      {save.isSuccess && <p role="status">Saved.</p>}
      <button type="submit" disabled={save.isPending} className="h-8 rounded-sm bg-ink px-3 text-s-xs font-medium text-paper disabled:opacity-60">
        Save restaurant details
      </button>
    </form>
  )
}

function VatTable({ settings }: { settings: StaffSettings }) {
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
            <VatRow key={c.code} category={c} />
          ))}
        </tbody>
      </table>
    </section>
  )
}

function VatRow({ category }: { category: StaffSettings['vatCategories'][number] }) {
  const [rate, setRate] = useState(String(category.ratePercent))
  const save = useSaveSettings((body: { name: string; ratePercent: number }) => api<void>(`/api/staff/settings/vat-categories/${category.code}`, { method: 'PUT', body }))
  return (
    <tr className="border-b border-rule">
      <td className="py-1">{category.name}</td>
      <td className="py-1 pl-3 text-right whitespace-nowrap">
        <input
          aria-label={`${category.name} rate (%)`}
          type="number"
          min={0}
          max={100}
          step="0.1"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          className="tabular h-8 w-20 rounded-sm border border-rule bg-paper px-2 text-right"
        />
        {/* The unit, shown; the field's name already says it. */}
        <span aria-hidden="true" className="ml-1.5 text-muted">
          %
        </span>
      </td>
      <td className="py-1 pl-3 text-right whitespace-nowrap">
        {/* The row names the category, so the button only needs to say Save; its full name keeps the category for screen readers. */}
        <button type="button" onClick={() => save.mutate({ name: category.name, ratePercent: Number(rate) })} disabled={save.isPending} className="h-8 rounded-sm border border-rule px-2 text-s-xs hover:bg-surface disabled:opacity-60">
          Save{' '}
          <span className="sr-only">{category.name}</span>
        </button>
        {save.isError && (
          <span role="alert" className="ml-2 text-s-xs text-error">
            Not saved
          </span>
        )}
      </td>
    </tr>
  )
}

function Closures() {
  const queryClient = useQueryClient()
  const closures = useQuery({ queryKey: ['staff', 'closures'], queryFn: () => api<Closure[]>('/api/staff/closures') })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['staff', 'closures'] })
  const add = useMutation({ mutationFn: (body: Omit<Closure, 'id'>) => api<Closure>('/api/staff/closures', { method: 'POST', body }), onSuccess: refresh })
  const remove = useMutation({ mutationFn: (id: string) => api<void>(`/api/staff/closures/${id}`, { method: 'DELETE' }), onSuccess: refresh })
  const [form, setForm] = useState({ date: '', service: '', reason: '' })
  const [noDate, setNoDate] = useState(false)
  const errors = { ...fieldErrorsOf(add.error), ...(noDate && !form.date ? { date: ['Choose the date of the closure.'] } : {}) }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    // The button stays live; without a date it says so under the field.
    if (!form.date) {
      setNoDate(true)
      // The date's own message says what is missing; focus goes to it.
      requestAnimationFrame(() => document.querySelector<HTMLElement>('form[aria-label="Add a closure"] [aria-invalid="true"]')?.focus())
      return
    }
    add.mutate({ date: form.date, service: (form.service || null) as Closure['service'], reason: form.reason }, { onSuccess: () => setForm({ date: '', service: '', reason: '' }) })
  }

  return (
    <section className="max-w-2xl space-y-3">
      <h2 className="text-s-base font-semibold">Closures</h2>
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
          {(closures.data ?? []).map((c) => (
            <tr key={c.id} className="border-b border-rule">
              <td className="py-1">{longDate(c.date)}</td>
              <td className="py-1">{c.service ?? 'All day'}</td>
              <td className="py-1">{c.reason || '—'}</td>
              <td className="py-1 text-right">
                <button type="button" aria-label={`Remove the closure on ${longDate(c.date)}`} onClick={() => remove.mutate(c.id)} className="grid size-8 place-items-center rounded-sm border border-rule">
                  <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {closures.data?.length === 0 && <p className="text-muted">No closures planned.</p>}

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
        <button type="submit" disabled={add.isPending} className="h-8 justify-self-start rounded-sm bg-ink px-3 text-s-xs font-medium text-paper disabled:opacity-60">
          Add closure
        </button>
      </form>
      {add.isError && !Object.keys(fieldErrorsOf(add.error)).length && <FormAlert>{staffProblem(add.error, 'The closure could not be added.')}</FormAlert>}
    </section>
  )
}
