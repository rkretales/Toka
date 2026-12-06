import { Plus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ApiProblem } from '../../app/api'
import { formatMoney } from '../../app/format'
import { FormAlert, SelectField, TextField } from '../ui/fields'
import { friendly, staffProblem } from '../ui/problems'
import { useSendQuote, useStaffPackages, type EventDetail, type QuoteLineInput } from './cateringAdminApi'

type Extra = { key: number; name: string; quantity: string; unitGross: string; vatCategory: string }

const vatCategories = [
  { code: 'food', label: 'Food 9%', rate: 9 },
  { code: 'delivery-fee', label: 'Delivery 9%', rate: 9 },
  { code: 'soft-drink', label: 'Soft drink 9%', rate: 9 },
  { code: 'alcohol', label: 'Alcohol 21%', rate: 21 },
]
const rateOf = (code: string) => vatCategories.find((c) => c.code === code)?.rate ?? 9

/** A line's VAT in cents, split from its gross as the server does: the net rounded to the cent, the rest VAT. */
const vatCents = (grossCents: number, rate: number) => grossCents - Math.round((grossCents * 100) / (100 + rate))

/** Builds the next Quote Version: one Package for the guest count, plus free lines for delivery, staff or hire. */
export function QuoteBuilder({ event }: { event: EventDetail }) {
  const packages = useStaffPackages()
  const send = useSendQuote(event.id)
  const latestPackage = event.versions[0]?.lines.find((l) => l.kind === 'catering-package')
  const [packageId, setPackageId] = useState(event.packageId ?? '')
  const [guests, setGuests] = useState(String(latestPackage?.quantity ?? event.guests))
  const [extras, setExtras] = useState<Extra[]>([])
  const [note, setNote] = useState('')
  const chosen = packages.data?.find((p) => p.package.id === packageId)

  const update = (key: number, change: Partial<Extra>) => setExtras(extras.map((x) => (x.key === key ? { ...x, ...change } : x)))

  // Checked here before sending: each number where it belongs, with focus on the first problem.
  const [tried, setTried] = useState(false)
  const whole = (value: string, low: number, high: number) => Number.isInteger(Number(value)) && value.trim() !== '' && Number(value) >= low && Number(value) <= high
  const check = (): Record<string, string> => {
    const found: Record<string, string> = {}
    if (packageId && !whole(guests, 1, 1000)) found.guests = 'Enter a number of guests from 1 to 1000.'
    for (const x of extras) {
      if (x.name.trim() === '') found[`name-${x.key}`] = 'Enter what the line is for.'
      if (!whole(x.quantity, 1, 1000)) found[`quantity-${x.key}`] = 'Enter a quantity from 1 to 1000.'
      if (x.unitGross.trim() === '' || !(Number(x.unitGross) > 0)) found[`price-${x.key}`] = 'Enter a price above €0.'
    }
    if (!packageId && extras.length === 0) found.package = 'Choose a package or add a line.'
    return found
  }
  const problems = tried ? check() : {}

  // What the version will come to, before it is sent: every line that can be priced yet.
  const priced = [
    ...(chosen && whole(guests, 1, 1000) ? [{ cents: Math.round(chosen.package.pricePerGuest.amount * 100) * Number(guests), rate: rateOf(chosen.vatCategory) }] : []),
    ...extras.filter((x) => whole(x.quantity, 1, 1000) && Number(x.unitGross) > 0).map((x) => ({ cents: Math.round(Number(x.unitGross) * 100) * Number(x.quantity), rate: rateOf(x.vatCategory) })),
  ]
  const currency = chosen?.package.pricePerGuest.currency ?? 'EUR'
  const totalCents = priced.reduce((sum, l) => sum + l.cents, 0)
  const vatTotalCents = priced.reduce((sum, l) => sum + vatCents(l.cents, l.rate), 0)
  const mark = (key: string) => (problems[key] ? [problems[key]] : undefined)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (send.isPending) return
    send.reset()
    setTried(true)
    if (Object.keys(check()).length > 0) {
      const form = e.currentTarget as HTMLFormElement
      requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    const lines: QuoteLineInput[] = [
      ...(packageId ? [{ packageId, quantity: Number(guests) }] : []),
      ...extras.map((x) => ({ name: x.name, quantity: Number(x.quantity), unitGross: Number(x.unitGross), vatCategory: x.vatCategory })),
    ]
    send.mutate(
      { lines, note },
      {
        onSuccess: () => {
          setExtras([])
          setTried(false)
          // The button was disabled while sending, so focus goes to what happened.
          requestAnimationFrame(() => document.getElementById('quote-sent')?.focus())
        },
      },
    )
  }

  return (
    <form onSubmit={submit} noValidate aria-label="New quote version" className="space-y-3 border-t border-rule pt-4">
      <h2 className="text-s-base font-semibold">New quote version</h2>
      <div className="grid max-w-2xl grid-cols-[minmax(0,1fr)_5rem] gap-3 sm:grid-cols-[1fr_7rem]">
        <SelectField label="Package" value={packageId} onChange={(e) => setPackageId(e.target.value)} errors={mark('package')}>
          <option value="">No package</option>
          {(packages.data ?? []).map((p) => (
            <option key={p.package.id} value={p.package.id}>
              {p.package.name.en} · {formatMoney(p.package.pricePerGuest, 'en')}/guest
            </option>
          ))}
        </SelectField>
        <TextField label="Guests" type="number" min={1} value={guests} onChange={(e) => setGuests(e.target.value)} disabled={!packageId} errors={mark('guests')} />
      </div>
      {chosen && <p className="tabular text-s-xs text-muted">Package line: {formatMoney({ amount: chosen.package.pricePerGuest.amount * Number(guests), currency: chosen.package.pricePerGuest.currency }, 'en')}</p>}

      {extras.map((x, i) => {
        const n = i + 1
        return (
          <fieldset key={x.key} className="grid max-w-2xl grid-cols-[1fr_1fr_auto] items-start gap-2 sm:grid-cols-[1fr_5rem_8rem_9rem_auto]">
            {/* The group carries the line's number; each field's own label stays short enough to sit on one line. */}
            <legend className="sr-only">Extra line {n}</legend>
            <div className="col-span-3 sm:col-span-1">
              <TextField label="Item" value={x.name} onChange={(e) => update(x.key, { name: e.target.value })} errors={mark(`name-${x.key}`)} />
            </div>
            <TextField label="Qty" type="number" min={1} value={x.quantity} onChange={(e) => update(x.key, { quantity: e.target.value })} errors={mark(`quantity-${x.key}`)} />
            <TextField label="Price incl. VAT" type="number" min={0} step="0.01" inputMode="decimal" value={x.unitGross} onChange={(e) => update(x.key, { unitGross: e.target.value })} errors={mark(`price-${x.key}`)} />
            <div className="col-span-2 sm:col-span-1">
            <SelectField label="VAT" value={x.vatCategory} onChange={(e) => update(x.key, { vatCategory: e.target.value })}>
              {vatCategories.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </SelectField>
            </div>
            <div>
              {/* An empty label line, so the button sits level with the fields whatever the type size. */}
              <span aria-hidden="true" className="invisible block font-medium">
                &nbsp;
              </span>
              <button
                type="button"
                aria-label={`Remove extra line ${n}`}
                onClick={(event) => {
                  // Focus moves to the line that takes its place, or to Add a line when it was the last.
                  const form = event.currentTarget.closest('form')
                  setExtras(extras.filter((e) => e.key !== x.key))
                  requestAnimationFrame(() => {
                    const next = form?.querySelectorAll<HTMLElement>('fieldset')[i]?.querySelector<HTMLElement>('input')
                    ;(next ?? form?.querySelector<HTMLElement>('[data-add-line]'))?.focus()
                  })
                }}
                className="mt-1 grid size-8 place-items-center rounded-sm border border-field-edge"
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
          </fieldset>
        )
      })}
      <button
        type="button"
        data-add-line=""
        onClick={(event) => {
          // The new line's name is the next thing to fill in, so focus goes there.
          const form = event.currentTarget.closest('form')
          setExtras([...extras, { key: Date.now() + extras.length, name: '', quantity: '1', unitGross: '', vatCategory: 'food' }])
          requestAnimationFrame(() => [...(form?.querySelectorAll<HTMLElement>('fieldset') ?? [])].at(-1)?.querySelector<HTMLElement>('input')?.focus())
        }}
        className="inline-flex h-8 items-center gap-1 rounded-sm border border-field-edge px-2 text-s-xs"
      >
        <Plus size={14} strokeWidth={1.5} aria-hidden="true" />
        Add a line
      </button>
      <div className="max-w-2xl">
        <TextField label="Note for the client" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {Object.keys(problems).length > 0 && <FormAlert>Check the highlighted fields.</FormAlert>}
      {send.isError && Object.keys(problems).length === 0 && (
        <FormAlert>{send.error instanceof ApiProblem && Object.values(send.error.errors)[0]?.[0] ? friendly(Object.values(send.error.errors)[0][0], 'line') : staffProblem(send.error, 'The quote could not be sent.')}</FormAlert>
      )}
      {priced.length > 0 && (
        <p className="tabular" aria-live="polite">
          Total <span className="font-semibold">{formatMoney({ amount: totalCents / 100, currency }, 'en')}</span>
          <span className="text-muted"> · of which VAT {formatMoney({ amount: vatTotalCents / 100, currency }, 'en')}</span>
        </p>
      )}
      {send.isSuccess && (
        <p id="quote-sent" role="status" tabIndex={-1} className="focus:outline-hidden">
          Version {send.data.number} sent to {event.guestEmail}.
        </p>
      )}
      {/* Not disabled while sending: a disabled button lets go of focus, and the send takes a moment. */}
      <button type="submit" aria-disabled={send.isPending || undefined} className="h-8 rounded-sm bg-ink px-3 text-s-xs font-medium text-paper aria-disabled:opacity-60">
        Send quote
      </button>
    </form>
  )
}
