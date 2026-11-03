import { Minus, Plus } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { ApiProblem } from '../../app/api'
import { formatMoney } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { usePublicMenu } from '../../guest/menu/menuApi'
import { useCloseBill, type Bill, type FloorBooking } from './floorApi'

type Item = { key: string; dishId: string | null; setMenuId: string | null; name: string; unit: number }

/** A light record of what the table had: items, quantities, how they paid (R25). Prices come from the menu. */
export function BillForm({ booking, onClosed, onCancel }: { booking: FloorBooking; onClosed: (bill: Bill) => void; onCancel: () => void }) {
  const titleId = useId()
  const menu = usePublicMenu('dine-in')
  const close = useCloseBill(booking.id)
  const currency = useRestaurant().data?.currency ?? 'EUR'
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [method, setMethod] = useState<'card' | 'cash' | ''>('')

  const items: Item[] = [
    ...(menu.data?.setMenus ?? []).map((s) => ({ key: `m:${s.id}`, dishId: null, setMenuId: s.id, name: s.name.en, unit: s.grossPricePerGuest.amount })),
    ...(menu.data?.sections ?? []).flatMap((s) => s.dishes.map((d) => ({ key: `d:${d.id}`, dishId: d.id, setMenuId: null, name: d.name.en, unit: d.grossPrice.amount }))),
  ]
  const chosen = items.filter((i) => (quantities[i.key] ?? 0) > 0)
  const total = chosen.reduce((sum, i) => sum + i.unit * quantities[i.key], 0)
  const change = (key: string, by: number) => setQuantities((current) => ({ ...current, [key]: Math.max(0, (current[key] ?? 0) + by) }))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (method === '') return
    close.mutate(
      { lines: chosen.map((i) => ({ dishId: i.dishId, setMenuId: i.setMenuId, quantity: quantities[i.key] })), paymentMethod: method },
      { onSuccess: onClosed },
    )
  }

  return (
    <form aria-labelledby={titleId} onSubmit={submit} className="space-y-3 border border-rule bg-surface p-4">
      <h2 id={titleId} className="text-s-lg font-semibold">
        Bill: {booking.guestName}
      </h2>
      <p className="text-muted">
        {booking.partySize} covers, {booking.tables.join(' + ') || booking.area}
      </p>
      {menu.isPending && <p className="text-muted">Loading the menu…</p>}
      <ul className="max-h-80 divide-y divide-rule overflow-y-auto border-y border-rule">
        {items.map((item) => (
          <li key={item.key} className="flex h-9 items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{item.name}</span>
            <span className="tabular w-16 text-right text-muted">{formatMoney({ amount: item.unit, currency }, 'en')}</span>
            <button type="button" aria-label={`Remove ${item.name}`} onClick={() => change(item.key, -1)} disabled={!quantities[item.key]} className="grid size-7 place-items-center rounded-sm border border-rule disabled:opacity-40">
              <Minus size={14} strokeWidth={1.5} aria-hidden="true" />
            </button>
            <span className="tabular w-6 text-center" aria-label={`${item.name} quantity`}>
              {quantities[item.key] ?? 0}
            </span>
            <button type="button" aria-label={`Add ${item.name}`} onClick={() => change(item.key, 1)} className="grid size-7 place-items-center rounded-sm border border-rule">
              <Plus size={14} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <p className="tabular flex justify-between font-medium">
        <span>Total incl. VAT</span>
        <span>{formatMoney({ amount: total, currency }, 'en')}</span>
      </p>
      <fieldset>
        <legend className="font-medium">Paid by</legend>
        <div className="mt-1 flex gap-4">
          {(['card', 'cash'] as const).map((m) => (
            <label key={m} className="inline-flex min-h-6 items-center gap-2">
              <input type="radio" name="method" checked={method === m} onChange={() => setMethod(m)} />
              {m === 'card' ? 'Card' : 'Cash'}
            </label>
          ))}
        </div>
      </fieldset>
      {close.isError && (
        <p role="alert" className="text-error">
          {close.error instanceof ApiProblem ? close.error.title : 'The bill could not be closed.'}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={chosen.length === 0 || method === '' || close.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-50">
          Close bill
        </button>
        <button type="button" onClick={onCancel} className="h-8 rounded-sm border border-rule px-3 hover:bg-paper">
          Cancel
        </button>
      </div>
    </form>
  )
}
