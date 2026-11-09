import { useQuery } from '@tanstack/react-query'
import { ChevronRight, IdCard } from 'lucide-react'
import { Fragment, useState } from 'react'
import { api } from '../../app/api'
import { formatMoney, todayIn } from '../../app/format'
import type { Money } from '../../app/types'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { kitchenKey, type Ticket } from '../kitchen/kitchenApi'
import { DateInput } from '../ui/fields'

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
  // An opened order shows its kitchen ticket: what it is for, where it goes, who to call.
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set())
  const toggle = (id: string) =>
    setOpened((now) => {
      const next = new Set(now)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const tickets = useQuery({
    queryKey: [...kitchenKey, date],
    queryFn: () => api<Ticket[]>(`/api/staff/kitchen/orders?date=${date}`),
    enabled: date !== '' && opened.size > 0,
  })

  const paid = (orders.data ?? []).filter((o) => o.status !== 'rejected' && o.status !== 'pending-payment')
  const takings = paid.reduce((sum, o) => sum + o.total.amount, 0)
  const money = (amount: number) => formatMoney({ amount, currency: orders.data?.[0]?.total.currency ?? 'EUR' }, 'en')

  return (
    <section aria-labelledby="orders-title" className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 id="orders-title" className="text-s-xl font-semibold">
          Orders
        </h1>
        <div className="w-44 text-s-xs">
          <DateInput label="Date" value={date} onChange={setChosen} align="end" />
        </div>
      </header>
      {orders.isError && <p role="alert">Orders could not be loaded.</p>}
      {orders.data && (
        <p className="tabular text-muted">
          {paid.length} paid {paid.length === 1 ? 'order' : 'orders'}, {money(takings)}
        </p>
      )}
      {/*
        From sm up a table; on a phone each order stacks (slot, reference and total; the guest;
        how it goes and where it is), so the total is never cut off. The explicit roles keep it a
        table for screen readers in browsers that drop a table's meaning once its rows stop
        displaying as rows.
      */}
      <table role="table" aria-label="Orders" className="tabular w-full border-collapse text-left max-sm:block">
        <thead role="rowgroup" className="border-b border-rule text-s-xs text-muted max-sm:sr-only">
          <tr role="row">
            <th role="columnheader" scope="col" className="py-1 pr-3 font-medium">Slot</th>
            <th role="columnheader" scope="col" className="py-1 pr-3 font-medium">Reference</th>
            <th role="columnheader" scope="col" className="py-1 pr-3 font-medium">Guest</th>
            <th role="columnheader" scope="col" className="py-1 pr-3 font-medium">Method</th>
            <th role="columnheader" scope="col" className="py-1 pr-3 font-medium">Status</th>
            <th role="columnheader" scope="col" className="py-1 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="max-sm:block">
          {(orders.data ?? []).map((o) => {
            const isOpen = opened.has(o.id)
            const detailId = `order-${o.id}`
            return (
              <Fragment key={o.id}>
                {/* The whole row opens the order for a pointer; the reference is the button for the keyboard. */}
                <tr
                  role="row"
                  onClick={() => toggle(o.id)}
                  className={`cursor-pointer border-b border-rule hover:bg-surface sm:h-9 max-sm:grid max-sm:grid-cols-[2.75rem_auto_minmax(0,1fr)_auto] max-sm:items-baseline max-sm:gap-x-3 max-sm:py-1.5 ${isOpen ? 'bg-surface' : ''} ${o.status === 'rejected' ? 'text-muted' : ''}`}
                >
                  <td role="cell" className="py-1 pr-3 max-sm:row-start-1 max-sm:p-0">{o.slotTime}</td>
                  <td role="cell" className="py-1 pr-3 whitespace-nowrap max-sm:col-start-2 max-sm:col-end-4 max-sm:row-start-1 max-sm:p-0">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={isOpen ? detailId : undefined}
                      onClick={(event) => {
                        event.stopPropagation()
                        toggle(o.id)
                      }}
                      className="-ml-1 inline-flex min-h-8 items-center gap-1 rounded-sm px-1 font-medium underline decoration-rule underline-offset-2 hover:decoration-ink"
                    >
                      <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" className={`shrink-0 transition-transform duration-[120ms] motion-reduce:transition-none ${isOpen ? 'rotate-90' : ''}`} />
                      {o.reference}
                    </button>
                  </td>
                  <td role="cell" className="py-1 pr-3 max-sm:col-start-2 max-sm:-col-end-1 max-sm:row-start-2 max-sm:p-0">{o.guestName}</td>
                  <td role="cell" className="py-1 pr-3 max-sm:col-start-2 max-sm:row-start-3 max-sm:p-0 max-sm:text-muted">{o.method === 'delivery' ? 'Delivery' : 'Takeaway'}</td>
                  <td role="cell" className="py-1 pr-3 max-sm:col-start-3 max-sm:-col-end-1 max-sm:row-start-3 max-sm:p-0">{statusLabels[o.status]}</td>
                  <td role="cell" className="py-1 text-right whitespace-nowrap max-sm:col-start-4 max-sm:row-start-1 max-sm:p-0">{formatMoney(o.total, 'en')}</td>
                </tr>
                {isOpen && (
                  <tr role="row" className="border-b border-rule bg-surface max-sm:block">
                    <td role="cell" colSpan={6} className="px-6 pt-1 pb-3 max-sm:block max-sm:pr-0 max-sm:pl-[3.5rem]">
                      <OrderDetail id={detailId} order={o} ticket={tickets.data?.find((t) => t.id === o.id)} loading={tickets.isPending} failed={tickets.isError} />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
      {orders.data?.length === 0 && <p className="text-muted">No orders for this day.</p>}
    </section>
  )
}

/** One order opened: its kitchen ticket. An unpaid order never reached the kitchen, so it has none. */
function OrderDetail({ id, order, ticket, loading, failed }: { id: string; order: ManagerOrder; ticket: Ticket | undefined; loading: boolean; failed: boolean }) {
  let body
  if (order.status === 'pending-payment') body = <p className="text-muted">Not paid, so it never reached the kitchen.</p>
  else if (loading) body = <p className="text-muted">Loading the order…</p>
  else if (failed) body = <p role="alert">The order could not be loaded.</p>
  else if (!ticket) body = <p className="text-muted">The kitchen has no ticket for this order.</p>
  else
    body = (
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <ul aria-label="Items" className="space-y-0.5">
          {ticket.lines.map((line) => (
            <li key={line.name}>{`${line.quantity} × ${line.name}`}</li>
          ))}
        </ul>
        <dl className="grid grid-cols-[auto_1fr] content-start gap-x-3 gap-y-0.5 text-s-xs">
          {ticket.address && (
            <>
              <dt className="text-muted">Deliver to</dt>
              <dd>{ticket.address}</dd>
            </>
          )}
          <dt className="text-muted">Phone</dt>
          <dd className="whitespace-nowrap">{ticket.guestPhone || '—'}</dd>
          {ticket.notes && (
            <>
              <dt className="text-muted">Notes</dt>
              <dd>{ticket.notes}</dd>
            </>
          )}
        </dl>
        {ticket.ageCheck && (
          <p className="flex items-center gap-1 text-s-xs font-semibold sm:col-span-2">
            <IdCard size={14} strokeWidth={1.5} aria-hidden="true" />
            Check ID: alcohol
          </p>
        )}
      </div>
    )
  return (
    <section id={id} aria-label={`Order ${order.reference}`}>
      {body}
    </section>
  )
}
