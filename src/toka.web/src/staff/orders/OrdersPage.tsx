import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../../app/api'
import { formatMoney, todayIn } from '../../app/format'
import type { Money } from '../../app/types'
import { useRestaurant } from '../../guest/booking/bookingApi'

type OrderStatus = 'pending-payment' | 'placed' | 'accepted' | 'preparing' | 'ready' | 'out-for-delivery' | 'completed' | 'rejected'

type ManagerOrder = { id: string; reference: string; status: OrderStatus; method: 'delivery' | 'takeaway'; slotTime: string; guestName: string; total: Money }

const statusLabels: Record<OrderStatus, string> = {
  'pending-payment': 'Awaiting payment',
  placed: 'New',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  'out-for-delivery': 'Out for delivery',
  completed: 'Completed',
  rejected: 'Rejected, refunded',
}

/** The Manager's view of a day's delivery and takeaway: every Order, its stage and what it took. */
export function OrdersPage() {
  const restaurant = useRestaurant()
  const today = restaurant.data ? todayIn(restaurant.data.timeZone) : ''
  const [chosen, setChosen] = useState<string | null>(null)
  const date = chosen ?? today
  const orders = useQuery({ queryKey: ['staff', 'orders', date], queryFn: () => api<ManagerOrder[]>(`/api/staff/orders?date=${date}`), enabled: date !== '' })

  const paid = (orders.data ?? []).filter((o) => o.status !== 'rejected' && o.status !== 'pending-payment')
  const takings = paid.reduce((sum, o) => sum + o.total.amount, 0)
  const money = (amount: number) => formatMoney({ amount, currency: orders.data?.[0]?.total.currency ?? 'EUR' }, 'en')

  return (
    <section aria-labelledby="orders-title" className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 id="orders-title" className="text-s-xl font-semibold">
          Orders
        </h1>
        <label className="text-s-xs">
          <span className="block font-medium">Date</span>
          <input type="date" value={date} onChange={(e) => e.target.value && setChosen(e.target.value)} className="mt-1 h-8 rounded-sm border border-rule bg-paper px-2" />
        </label>
      </header>
      {orders.isError && <p role="alert">Orders could not be loaded.</p>}
      {orders.data && (
        <p className="tabular text-muted">
          {paid.length} paid {paid.length === 1 ? 'order' : 'orders'}, {money(takings)}
        </p>
      )}
      <table aria-label="Orders" className="tabular w-full border-collapse text-left">
        <thead className="border-b border-rule text-s-xs text-muted">
          <tr>
            <th scope="col" className="py-1 font-medium">Slot</th>
            <th scope="col" className="py-1 font-medium">Reference</th>
            <th scope="col" className="py-1 font-medium">Guest</th>
            <th scope="col" className="py-1 font-medium">Method</th>
            <th scope="col" className="py-1 font-medium">Status</th>
            <th scope="col" className="py-1 pl-3 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {(orders.data ?? []).map((o) => (
            <tr key={o.id} className={`h-9 border-b border-rule ${o.status === 'rejected' ? 'text-muted' : ''}`}>
              <td className="py-1">{o.slotTime}</td>
              <td className="py-1">{o.reference}</td>
              <td className="py-1">{o.guestName}</td>
              <td className="py-1">{o.method === 'delivery' ? 'Delivery' : 'Takeaway'}</td>
              <td className="py-1">{statusLabels[o.status]}</td>
              <td className="py-1 pl-3 text-right">{formatMoney(o.total, 'en')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {orders.data?.length === 0 && <p className="text-muted">No orders for this day.</p>}
    </section>
  )
}
