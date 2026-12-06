import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlarmClock, Bike, Hourglass, IdCard, MessageSquareText, ShoppingBag } from 'lucide-react'
import { Fragment, useState } from 'react'
import { api } from '../../app/api'
import { todayIn } from '../../app/format'
import type { LiveStatus } from '../../app/live'
import { useLiveStatus } from '../../app/useLiveStatus'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { ActionAlert } from '../ui/ActionAlert'
import { SidewaysFrame } from '../ui/SidewaysFrame'
import { isOpen, kitchenKey, kitchenStages, useKitchenOrders, type Ticket } from './kitchenApi'
import { lateness, minutesFrom } from '../ui/lateness'
import { useClock } from '../ui/useClock'

/** How the board says its connection stands: a dot, a tint and the word, never the colour alone. */
const liveLook: Record<LiveStatus, { label: string; tone: string; dot: string }> = {
  live: { label: 'Live', tone: 'border-success bg-success-soft', dot: 'bg-success' },
  connecting: { label: 'Connecting…', tone: 'border-warning bg-warning-soft', dot: 'bg-warning' },
  reconnecting: { label: 'Reconnecting…', tone: 'border-warning bg-warning-soft', dot: 'bg-warning' },
  offline: { label: 'Offline, refresh to reconnect', tone: 'border-error bg-error-soft', dot: 'bg-error' },
}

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

/**
 * Past its slot while the house still owes it to the guest: how many minutes late, else nothing.
 * That is a ticket still being made, and one on the road, where the guest is at home waiting. A
 * ticket ready on the pass is waiting on its guest or rider instead, and is not late.
 */
function lateBy(t: Ticket, now: string) {
  if (!now || !['placed', 'accepted', 'preparing', 'out-for-delivery'].includes(t.status)) return 0
  return Math.max(0, minutesOf(now) - minutesOf(t.slotTime))
}

/**
 * What a ticket's slot means at the stage it has reached, in words, so the time never stands alone:
 *
 * - still being made (new, accepted, preparing): "Due in 18 min", "Due now", then "Late 12 min";
 * - ready on the pass: "Pickup in 5 min" or "Delivery due in 5 min" up to the slot, and from then
 *   "Waiting 2 min", counted from the slot, the moment the guest or the rider was expected;
 * - on the road: "En route · due in 5 min", then, in the late banner, "Late 7 min · En route".
 *
 * `past` is true once the slot has gone by. Nothing is said before the clock is known.
 */
function timingCue(t: Ticket, now: string): { text: string; past: boolean } | null {
  if (!now) return null
  const left = minutesFrom(now, t.slotTime)
  const past = left < 0
  const until = left === 0 ? 'now' : `in ${lateness(left)}`
  switch (t.status) {
    case 'placed':
    case 'accepted':
    case 'preparing':
      return { text: past ? `Late ${lateness(-left)}` : `Due ${until}`, past }
    case 'ready':
      return { text: past ? `Waiting ${lateness(-left)}` : `${t.method === 'delivery' ? 'Delivery due' : 'Pickup'} ${until}`, past }
    case 'out-for-delivery':
      // Past its slot it is late, and the banner says so (with "En route"); this line is then not shown.
      return { text: past ? `Late ${lateness(-left)} · En route` : `En route · due ${until}`, past }
    default:
      return null
  }
}

/** The Kitchen Screen: today's paid orders by stage, in slot order, live. */
export function KitchenScreen() {
  const queryClient = useQueryClient()
  const restaurant = useRestaurant()
  const date = restaurant.data ? todayIn(restaurant.data.timeZone) : ''
  const board = useKitchenOrders(date)
  const now = useClock(restaurant.data?.timeZone)
  const live = liveLook[useLiveStatus('/hubs/kitchen')]
  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api<void>(`/api/staff/orders/${id}/status`, { method: 'POST', body: { status } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: kitchenKey }),
  })
  const [rejecting, setRejecting] = useState<string | null>(null)

  if (board.isPending) return <p className="text-muted">Loading orders…</p>
  if (board.isError) return <p role="alert">Orders could not be loaded. Refresh to try again.</p>

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="mr-auto text-s-xl font-semibold">Kitchen</h1>
        {/* Whether the board is being fed: a stale board must never pass for a live one. */}
        <p role="status" className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-s-xs font-medium ${live.tone}`}>
          <span aria-hidden="true" className={`size-1.5 rounded-full ${live.dot}`} />
          {live.label}
        </p>
        <p className="tabular rounded-full border border-field-edge bg-surface px-3 py-1 text-s-xs font-medium">{board.data.filter(isOpen).length} open orders</p>
      </header>
      <ActionAlert
        error={move.error}
        subject={`${board.data.find((t) => t.id === move.variables?.id)?.reference ?? 'This order'}`}
        onDismiss={() => move.reset()}
      />
      {/* One row, left to right in the order a ticket moves; it scrolls sideways rather than wrap. Each column runs to the foot of the screen. */}
      <SidewaysFrame className="grid auto-cols-[minmax(12rem,1fr)] grid-flow-col gap-2.5 pb-2">
        {kitchenStages.map((column) => {
          // Soonest first in every column, whatever order the orders came in: 19:00 stands above 19:15.
          const tickets = board.data.filter((t) => t.status === column.status).sort((a, b) => a.slotTime.localeCompare(b.slotTime))
          return (
            <section key={column.status} aria-label={`${column.title} (${tickets.length})`} className="flex min-h-[calc(100dvh-11rem)] flex-col overflow-hidden rounded-sm border border-rule bg-surface">
              <div aria-hidden="true" className={`h-1 shrink-0 ${column.accent}`} />
              <h2 className="flex items-center justify-between gap-2 border-b border-rule px-3 py-2 text-s-base font-semibold">
                {column.title}
                <span className="tabular min-w-7 rounded-full border border-field-edge bg-raised px-2 text-center">{tickets.length}</span>
              </h2>
              <div className="space-y-2.5 p-2">
                {tickets.map((t) => {
                  const next = nextStep(t)
                  const late = lateBy(t, now)
                  const cue = timingCue(t, now)
                  return (
                    <article key={t.id} aria-label={t.reference} className={`overflow-hidden rounded-sm border bg-raised shadow-card ${late > 0 ? 'border-l-4 border-error' : 'border-rule'}`}>
                      {/* Lateness has a banner of its own across the ticket's head, never squeezed beside the time. */}
                      {late > 0 && (
                        <p data-late className="flex items-center gap-1.5 border-b border-error bg-error-soft px-3 py-1.5 font-semibold whitespace-nowrap">
                          <AlarmClock size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-error" />
                          {/* On the road the banner still says where the order is: late, and already with the rider. */}
                          {`Late ${lateness(late)}${t.status === 'out-for-delivery' ? ' · En route' : ''}`}
                        </p>
                      )}
                      <div className="p-3">
                        <header className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                          {/* The time is the slot the guest was given, and is named so; what it means at this stage is said beneath. */}
                          <p>
                            <span className="block text-s-xs font-medium text-muted">Slot</span>
                            <span className="tabular mt-0.5 block text-s-2xl leading-none font-semibold">{t.slotTime}</span>
                          </p>
                          {/* How it goes out decides who the pass hands it to, so both are drawn at one weight: Delivery in info on its tint, Takeaway in a `muted` edge (7:1 on the ticket) on `surface`. Neither may look switched off. */}
                          <span data-method={t.method} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-s-xs font-medium whitespace-nowrap ${t.method === 'delivery' ? 'border-info bg-info-soft' : 'border-muted bg-surface'}`}>
                            {t.method === 'delivery' ? <Bike size={14} strokeWidth={1.5} aria-hidden="true" /> : <ShoppingBag size={14} strokeWidth={1.5} aria-hidden="true" />}
                            {t.method === 'delivery' ? 'Delivery' : 'Takeaway'}
                          </span>
                        </header>
                        {/* How the slot stands at this stage. A late ticket has said so in its banner; a slot gone by on the pass, where the order waits on its guest, takes an hourglass. */}
                        {cue && late === 0 && (
                          <p data-timing className="tabular mt-1.5 flex items-center gap-1 text-s-xs font-semibold">
                            {cue.past && <Hourglass size={14} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-warning" />}
                            {cue.text}
                          </p>
                        )}
                        {/* Each fact is its own piece, spaced rather than dotted, so a wrapped line never starts or ends on a stray separator. */}
                        <p className="mt-2 flex flex-wrap gap-x-2.5 text-s-xs text-muted">
                          <span className="font-semibold text-ink">{t.reference}</span>
                          <span>{t.guestName}</span>
                          <span className="whitespace-nowrap">{t.guestPhone}</span>
                        </p>
                        {t.address && <p className="text-s-xs">{t.address}</p>}
                        {/* The dishes are what the pass reads from arm's length: larger than the rest, the count heaviest. */}
                        <ul className="mt-2.5 space-y-1 border-t border-rule pt-2.5 text-s-lg leading-snug font-medium tracking-[-0.01em] hyphens-none">
                          {t.lines.map((l) => (
                            // The count stands in a column of its own, so a long name wraps beside it, not under it.
                            <li key={l.name} className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-1.5">
                              <span className="tabular font-semibold">{l.quantity} ×</span>{' '}
                              {/* A name wraps between its words only: a hyphenated word (saikyo-yaki) is never split at its hyphen. */}
                              <span>
                                {l.name.split(' ').map((word, index) => (
                                  <Fragment key={index}>
                                    {index > 0 && ' '}
                                    <span className="whitespace-nowrap">{word}</span>
                                  </Fragment>
                                ))}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {t.notes && (
                          <p className="mt-2.5 flex items-start gap-1.5 rounded-sm border-l-2 border-warning bg-warning-soft px-2 py-1.5 font-medium">
                            <MessageSquareText size={16} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0" />
                            {t.notes}
                          </p>
                        )}
                        {t.ageCheck && (
                          <p className="mt-2 flex items-center gap-1.5 rounded-sm border-l-2 border-shu-ink bg-shu-soft px-2 py-1.5 font-semibold">
                            <IdCard size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-shu-ink" />
                            Check ID: alcohol
                          </p>
                        )}
                        <div className="mt-3 flex flex-wrap gap-2">
                          {/* The next step is the `action` key: solid ink under paper in light; in dark the same inversion in warm paper-ivory (13.0:1 on the ticket) under sumi words (13.8:1), never pure-white glare. Reject stays a subordinate `muted` outline beside it. */}
                          {next && (
                            <button
                              type="button"
                              onClick={() => move.isPending || move.mutate({ id: t.id, status: next.status })}
                              aria-disabled={move.isPending || undefined}
                              className="h-11 flex-1 rounded-sm border border-action-edge bg-action px-4 font-semibold whitespace-nowrap text-action-fg transition-opacity duration-150 ease-[var(--ease-out)] hover:opacity-90 aria-disabled:opacity-60"
                            >
                              {next.label}
                            </button>
                          )}
                          {(t.status === 'placed' || t.status === 'accepted') &&
                            (rejecting === t.id ? (
                              <button type="button" onClick={() => move.mutate({ id: t.id, status: 'rejected' }, { onSettled: () => setRejecting(null) })} className="h-11 rounded-sm border border-error bg-error-soft px-3 text-s-xs font-semibold whitespace-nowrap">
                                Reject and refund
                              </button>
                            ) : (
                              <button type="button" onClick={() => setRejecting(t.id)} className="h-11 min-w-16 rounded-sm border border-muted px-3 text-s-xs font-medium transition-colors duration-150 ease-[var(--ease-out)] hover:border-error hover:bg-error-soft">
                                Reject
                              </button>
                            ))}
                        </div>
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
