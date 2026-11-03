import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bike, IdCard, ShoppingBag } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, ApiProblem } from '../../app/api'
import { subscribe } from '../../app/live'
import { useRestaurant } from '../../guest/booking/bookingApi'

type Ticket = {
  id: string
  reference: string
  status: string
  method: 'delivery' | 'takeaway'
  slotTime: string
  guestName: string
  guestPhone: string
  address: string
  notes: string
  ageCheck: boolean
  lines: { name: string; quantity: number }[]
}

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

const todayIn = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

/** The Kitchen Screen: today's paid orders by stage, in slot order, live. */
export function KitchenScreen() {
  const queryClient = useQueryClient()
  const restaurant = useRestaurant()
  const date = restaurant.data ? todayIn(restaurant.data.timeZone) : ''
  const board = useQuery({ queryKey: ['staff', 'kitchen', 'orders', date], queryFn: () => api<Ticket[]>(`/api/staff/kitchen/orders?date=${date}`), enabled: date !== '' })
  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api<void>(`/api/staff/orders/${id}/status`, { method: 'POST', body: { status } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['staff', 'kitchen', 'orders'] }),
  })
  const [rejecting, setRejecting] = useState<string | null>(null)
  useEffect(() => subscribe('/hubs/kitchen', 'OrderChanged', () => void queryClient.invalidateQueries({ queryKey: ['staff', 'kitchen', 'orders'] })), [queryClient])

  if (board.isPending) return <p className="text-muted">Loading orders…</p>
  if (board.isError) return <p role="alert">Orders could not be loaded. Refresh to try again.</p>

  return (
    <div className="space-y-3">
      <header className="flex items-baseline justify-between">
        <h1 className="text-s-xl font-semibold">Kitchen</h1>
        <p className="tabular text-muted">{board.data.filter((t) => t.status !== 'completed' && t.status !== 'rejected').length} open orders</p>
      </header>
      {move.isError && (
        <p role="alert" className="text-error">
          {move.error instanceof ApiProblem ? move.error.title : 'That change did not go through.'}
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
        {columns.map((column) => {
          const tickets = board.data.filter((t) => t.status === column.status)
          return (
            <section key={column.status} aria-label={`${column.title} (${tickets.length})`} className="min-h-40 rounded-sm bg-surface p-2">
              <h2 className="mb-2 flex justify-between text-s-xs font-semibold tracking-wide uppercase">
                {column.title}
                <span className="tabular text-muted">{tickets.length}</span>
              </h2>
              <div className="space-y-2">
                {tickets.map((t) => {
                  const next = nextStep(t)
                  return (
                    <article key={t.id} aria-label={t.reference} className="border border-rule bg-paper p-2">
                      <header className="flex items-center justify-between gap-2">
                        <span className="tabular text-s-lg font-semibold">{t.slotTime}</span>
                        <span className="flex items-center gap-1 text-s-xs">
                          {t.method === 'delivery' ? <Bike size={14} strokeWidth={1.5} aria-hidden="true" /> : <ShoppingBag size={14} strokeWidth={1.5} aria-hidden="true" />}
                          {t.method === 'delivery' ? 'Delivery' : 'Takeaway'}
                        </span>
                      </header>
                      <p className="text-s-xs text-muted">
                        {t.reference} · {t.guestName} · {t.guestPhone}
                      </p>
                      {t.address && <p className="text-s-xs">{t.address}</p>}
                      <ul className="mt-1">
                        {t.lines.map((l) => (
                          <li key={l.name}>
                            {l.quantity} × {l.name}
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
                          <button type="button" onClick={() => move.mutate({ id: t.id, status: next.status })} disabled={move.isPending} className="h-8 rounded-sm bg-ink px-3 text-s-xs font-medium text-paper disabled:opacity-60">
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
      </div>
    </div>
  )
}
