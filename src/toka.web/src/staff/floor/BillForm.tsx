import { CircleAlert, Minus, Plus } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { formatMoney } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { usePublicMenu } from '../../guest/menu/menuApi'
import { FormAlert, TextField } from '../ui/fields'
import { staffProblem } from '../ui/problems'
import { useCloseBill, type Bill, type FloorBooking } from './floorApi'
import { PanelFoot } from '../ui/SidePanel'

type Item = { key: string; dishId: string | null; setMenuId: string | null; name: string; unit: number }
type Group = { id: string; title: string; items: Item[] }

/** Lower case without accents, so "sake" finds "Saké" and "BREAM" finds "Sea bream". */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('en')

const stepper = 'grid size-8 shrink-0 place-items-center rounded-sm border border-field-edge hover:bg-surface disabled:opacity-40 disabled:hover:bg-transparent'

/**
 * A light record of what the table had: items, quantities, how they paid (R25). Prices come from
 * the menu, listed as the guest sees it (set menus first, then each section in menu order) with a
 * field to find a dish by name. What is on the bill stays on it while the list is narrowed.
 */
export function BillForm({ booking, onClosed, onCancel }: { booking: FloorBooking; onClosed: (bill: Bill) => void; onCancel: () => void }) {
  const titleId = useId()
  const menu = usePublicMenu('dine-in')
  const close = useCloseBill(booking.id)
  const currency = useRestaurant().data?.currency ?? 'EUR'
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [method, setMethod] = useState<'card' | 'cash' | ''>('')
  const [find, setFind] = useState('')

  const setMenus = menu.data?.setMenus ?? []
  const groups: Group[] = [
    ...(setMenus.length > 0
      ? [{ id: 'set-menus', title: 'Set menus', items: setMenus.map((s) => ({ key: `m:${s.id}`, dishId: null, setMenuId: s.id, name: s.name.en, unit: s.grossPricePerGuest.amount })) }]
      : []),
    ...(menu.data?.sections ?? []).map((s) => ({
      id: s.id,
      title: s.name.en,
      items: s.dishes.map((d) => ({ key: `d:${d.id}`, dishId: d.id, setMenuId: null, name: d.name.en, unit: d.grossPrice.amount })),
    })),
  ]
  const items = groups.flatMap((g) => g.items)
  const query = fold(find.trim())
  const shown = groups.map((g) => ({ ...g, items: g.items.filter((i) => fold(i.name).includes(query)) })).filter((g) => g.items.length > 0)

  const chosen = items.filter((i) => (quantities[i.key] ?? 0) > 0)
  const total = chosen.reduce((sum, i) => sum + i.unit * quantities[i.key], 0)
  const change = (key: string, by: number) => setQuantities((current) => ({ ...current, [key]: Math.max(0, (current[key] ?? 0) + by) }))

  // The button stays live; pressing it with something missing says what.
  const [missing, setMissing] = useState<string[]>([])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const needs = [...(chosen.length === 0 ? ['Add at least one dish.'] : []), ...(method === '' ? ['Choose how they paid.'] : [])]
    setMissing(needs)
    if (needs.length > 0 || method === '') {
      // Focus goes to the first thing to fix: the dish search, or the payment choice.
      const form = event.currentTarget as HTMLFormElement
      ;(chosen.length === 0 ? form.querySelector<HTMLElement>('input[type="search"]') : form.querySelector<HTMLElement>('input[name="method"]'))?.focus()
      return
    }
    close.mutate(
      { lines: chosen.map((i) => ({ dishId: i.dishId, setMenuId: i.setMenuId, quantity: quantities[i.key] })), paymentMethod: method },
      { onSuccess: onClosed },
    )
  }

  return (
    <form aria-labelledby={titleId} onSubmit={submit} className="space-y-3">
      <h2 id={titleId} className="text-s-lg font-semibold">
        Bill: {booking.guestName}
      </h2>
      <p className="text-muted">
        {booking.partySize} covers, {booking.tables.join(' + ') || booking.area}
      </p>
      <TextField
        label="Find a dish"
        type="search"
        autoComplete="off"
        value={find}
        onChange={(e) => setFind(e.target.value)}
        // Enter narrows the list; it must never close the bill.
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault()
        }}
      />
      {menu.isPending && <p className="text-muted">Loading the menu…</p>}
      {/* scroll-pt: a dish tabbed to (either way) scrolls clear of its section's stuck heading. */}
      <div className="max-h-[55dvh] scroll-pt-11 overflow-y-auto border-y border-rule">
        {shown.map((group) => {
          const headingId = `${titleId}-${group.id}`
          return (
            <div key={group.id}>
              <h3 id={headingId} className="sticky top-0 z-[2] bg-paper pt-3 pb-1.5 font-semibold shadow-[inset_0_-1px_0_var(--rule),0_-4px_0_var(--paper)]">
                {group.title}
              </h3>
              <ul aria-labelledby={headingId} className="divide-y divide-rule">
                {group.items.map((item) => {
                  const quantity = quantities[item.key] ?? 0
                  return (
                    <li key={item.key} className="flex min-h-10 items-center gap-2 py-1">
                      <span className={`min-w-0 flex-1 leading-tight ${quantity > 0 ? 'font-medium' : ''}`}>{item.name}</span>
                      <span className="tabular w-16 shrink-0 text-right text-muted">{formatMoney({ amount: item.unit, currency }, 'en')}</span>
                      <button type="button" aria-label={`Remove ${item.name}`} onClick={() => change(item.key, -1)} disabled={quantity === 0} className={stepper}>
                        <Minus size={16} strokeWidth={1.5} aria-hidden="true" />
                      </button>
                      <span className={`tabular w-6 shrink-0 text-center ${quantity > 0 ? 'font-medium' : 'text-muted'}`} aria-label={`${item.name} quantity`}>
                        {quantity}
                      </span>
                      <button type="button" aria-label={`Add ${item.name}`} onClick={() => change(item.key, 1)} className={stepper}>
                        <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
        {menu.data && shown.length === 0 && <p className="py-3 text-muted">No dish matches “{find.trim()}”.</p>}
      </div>
      <p className="tabular flex justify-between font-medium">
        <span>Total incl. VAT</span>
        <span>{formatMoney({ amount: total, currency }, 'en')}</span>
      </p>
      <fieldset className="rounded-sm aria-invalid:outline aria-invalid:outline-1 aria-invalid:outline-offset-4 aria-invalid:outline-error" aria-invalid={missing.includes('Choose how they paid.') && method === '' ? true : undefined} aria-describedby={missing.includes('Choose how they paid.') && method === '' ? 'bill-method-error' : undefined}>
        <legend className="font-medium">Paid by</legend>
        <div className="mt-1 flex gap-4">
          {(['card', 'cash'] as const).map((m) => (
            <label key={m} className="inline-flex min-h-8 items-center gap-2">
              <input type="radio" name="method" checked={method === m} onChange={() => setMethod(m)} />
              {m === 'card' ? 'Card' : 'Cash'}
            </label>
          ))}
        </div>
        {missing.includes('Choose how they paid.') && method === '' && (
          <p id="bill-method-error" className="mt-1 flex items-start gap-1 text-s-xs text-error">
            <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="mt-px shrink-0" />
            Choose how they paid.
          </p>
        )}
      </fieldset>
      {missing.length > 0 ? (
        <FormAlert>{missing.length > 1 ? 'Add at least one dish, and choose how they paid.' : missing[0] === 'Choose how they paid.' ? 'Check the highlighted field.' : missing[0]}</FormAlert>
      ) : (
        close.isError && <FormAlert>{staffProblem(close.error, 'The bill could not be closed.')}</FormAlert>
      )}
      <PanelFoot>
        <button type="submit" disabled={close.isPending} className="tabular h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-50">
          Close bill · {formatMoney({ amount: total, currency }, 'en')}
        </button>
        <button type="button" onClick={onCancel} className="h-8 rounded-sm border border-field-edge px-3 hover:bg-surface">
          Cancel
        </button>
      </PanelFoot>
    </form>
  )
}
