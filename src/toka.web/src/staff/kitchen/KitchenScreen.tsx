import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlarmClock, Bike, IdCard, ShoppingBag } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../../app/api'
import { nowIn, todayIn } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { ActionAlert } from '../ui/ActionAlert'
import { SidewaysFrame } from '../ui/SidewaysFrame'
import { isOpen, kitchenKey, useKitchenOrders, type Ticket } from './kitchenApi'
import { lateness } from '../ui/lateness'

const columns = [
  { status: 'placed', title: 'New' },
  { status: 'accepted', title: 'Accepted' },
  { status: 'preparing', title: 'Preparing' },
  { status: 'ready', title: 'Ready' },
  { status: 'out-for-delivery', title: 'Out for delivery' },
]

/** The next step for a ticket, following R37; delivery goes out before it is done. */
function nextStep(t: Ticket): { status: string; label: string } | null {
  switch (t.status) {
    case 'placed':
      return { status: 'accepted', label: 'Accept' }
    case 'accepted':
      return { status: 'preparing', label: 'Start' }
    case 'preparing':
      return { status: 'ready', label: 'Ready' }
    case 'ready':
      return t.method === 'delivery' ? { status: 'out-for-delivery', label: 'Out for delivery' } : { status: 'completed', label: 'Collected' }
    case 'out-for-delivery':
      return { status: 'completed', label: 'Delivered' }
    default:
      return null
  }
}

/** Minutes since midnight for an hh:mm time. */
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** The restaurant's time now, refreshed every half minute so a ticket turns late on its own. */
function useClock(timeZone: string | undefined) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), 30_000)
    return () => clearInterval(timer)
  }, [])
  return timeZone ? nowIn(timeZone) : ''
}

/** Still in the kitchen's hands and past its slot: how many minutes late, else nothing. */
function lateBy(t: Ticket, now: string) {
  if (!now || !['placed', 'accepted', 'preparing'].includes(t.status)) return 0
  return Math.max(0, minutesOf(now) - minutesOf(t.slotTime))
}

/** The Kitchen Screen: today's paid orders by stage, in slot order, live. */
export function KitchenScreen() {
  const queryClient = useQueryClient()
  const restaurant = useRestaurant()
  const date = restaurant.data ? todayIn(restaurant.data.timeZone) : ''
  const board = useKitchenOrders(date)
  const now = useClock(restaurant.data?.timeZone)
  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api<void>(`/api/staff/orders/${id}/status`, { method: 'POST', body: { status } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: kitchenKey }),
  })
  const [rejecting, setRejecting] = useState<string | null>(null)

  if (board.isPending) return <p className="text-muted">Loading orders…</p>
  if (board.isError) return <p role="alert">Orders could not be loaded. Refresh to try again.</p>

  return (
    <div className="space-y-3">
      <header className="flex items-baseline justify-between">
        <h1 className="text-s-xl font-semibold">Kitchen</h1>
        <p className="tabular text-muted">{board.data.filter(isOpen).length} open orders</p>
      </header>
      <ActionAlert
        error={move.error}
        subject={`${board.data.find((t) => t.id === move.variables?.id)?.reference ?? 'This order'}`}
        onDismiss={() => move.reset()}
      />
      {/* One row, left to right in the order a ticket moves; it scrolls sideways rather than wrap. */}
      <SidewaysFrame className="grid auto-cols-[minmax(12rem,1fr)] grid-flow-col gap-3 pb-2">
        {columns.map((column) => {
          const tickets = board.data.filter((t) => t.status === column.status)
          return (
            <section key={column.status} aria-label={`${column.title} (${tickets.length})`} className="min-h-40 rounded-sm bg-surface p-2">
              <h2 className="mb-2 flex justify-between text-s-xs font-semibold">
                {column.title}
                <span className="tabular text-muted">{tickets.length}</span>
              </h2>
              <div className="space-y-2">
                {tickets.map((t) => {
                  const next = nextStep(t)
                  const late = lateBy(t, now)
                  return (
                    <article key={t.id} aria-label={t.reference} className={`border bg-paper p-2 ${late > 0 ? 'border-error border-l-4' : 'border-rule'}`}>
                      {/* The time and how it goes out on one line; lateness on a line of its own beneath, never squeezed. */}
                      <header>
                        <div className="flex flex-wrap items-center justify-between gap-x-2">
                          <span className="tabular text-s-xl font-semibold">{t.slotTime}</span>
                          <span className="flex items-center gap-1 text-s-xs whitespace-nowrap">
                            {t.method === 'delivery' ? <Bike size={14} strokeWidth={1.5} aria-hidden="true" /> : <ShoppingBag size={14} strokeWidth={1.5} aria-hidden="true" />}
                            {t.method === 'delivery' ? 'Delivery' : 'Takeaway'}
                          </span>
                        </div>
                        {late > 0 && (
                          <p className="flex items-center gap-1 text-s-xs font-semibold whitespace-nowrap text-error">
                            <AlarmClock size={14} strokeWidth={1.5} aria-hidden="true" />
                            {`Late ${lateness(late)}`}
                          </p>
                        )}
                      </header>
                      <p className="text-s-xs text-muted">
                        {t.reference} · {t.guestName} · <span className="whitespace-nowrap">{t.guestPhone}</span>
                      </p>
                      {t.address && <p className="text-s-xs">{t.address}</p>}
                      {/* The dishes are what the pass reads from arm's length: larger than the rest. */}
                      <ul className="mt-2 space-y-0.5 text-s-lg leading-snug">
                        {t.lines.map((l) => (
                          <li key={l.name}>
                            <span className="tabular font-semibold">{l.quantity} ×</span> {l.name}
                          </li>
                        ))}
                      </ul>
                      {t.notes && <p className="mt-1 text-s-xs italic">{t.notes}</p>}
                      {t.ageCheck && (
                        <p className="mt-1 flex items-center gap-1 text-s-xs font-semibold">
                          <IdCard size={14} strokeWidth={1.5} aria-hidden="true" />
                          Check ID: alcohol
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-1">
                        {next && (
                          <button type="button" onClick={() => move.isPending || move.mutate({ id: t.id, status: next.status })} aria-disabled={move.isPending || undefined} className="h-8 rounded-sm bg-ink px-3 text-s-xs font-medium text-paper aria-disabled:opacity-60">
                            {next.label}
                          </button>
                        )}
                        {(t.status === 'placed' || t.status === 'accepted') &&
                          (rejecting === t.id ? (
                            <button type="button" onClick={() => move.mutate({ id: t.id, status: 'rejected' }, { onSettled: () => setRejecting(null) })} className="h-8 rounded-sm border border-error px-2 text-s-xs text-error">
                              Reject and refund
                            </button>
                          ) : (
                            <button type="button" onClick={() => setRejecting(t.id)} className="h-8 rounded-sm px-2 text-s-xs text-muted underline">
                              Reject
                            </button>
                          ))}
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          )
        })}
      </SidewaysFrame>
    </div>
  )
}
