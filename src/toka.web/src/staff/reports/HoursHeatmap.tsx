import { Fragment, useState } from 'react'
import type { OverviewFigures, Weekday } from './reportsApi'

const weekdays: { key: Weekday; label: string }[] = [
  { key: 'tuesday', label: 'Tue' },
  { key: 'wednesday', label: 'Wed' },
  { key: 'thursday', label: 'Thu' },
  { key: 'friday', label: 'Fri' },
  { key: 'saturday', label: 'Sat' },
  { key: 'sunday', label: 'Sun' },
]
const hours = Array.from({ length: 11 }, (_, i) => 12 + i)
const steps = ['var(--heat-1)', 'var(--heat-2)', 'var(--heat-3)', 'var(--heat-4)', 'var(--heat-5)']

type Cell = OverviewFigures['busiestHours'][number]

/** Guests served by weekday and hour (Covers arriving plus Orders due): one hue, light to dark. */
export function HoursHeatmap({ cells }: { cells: Cell[] }) {
  const [hover, setHover] = useState<Cell | null>(null)
  const find = (weekday: Weekday, hour: number) => cells.find((c) => c.weekday === weekday && c.hour === hour)
  const load = (c?: Cell) => (c ? c.covers + c.orders : 0)
  const max = Math.max(1, ...cells.map(load))
  const peak = cells.reduce<Cell | null>((best, c) => (best === null || load(c) > load(best) ? c : best), null)

  return (
    <figure className="space-y-2">
      <div
        role="img"
        aria-label={`Busiest hours by weekday${peak ? `. Peak: ${peak.weekday} at ${peak.hour}:00 with ${peak.covers} covers and ${peak.orders} orders.` : '.'}`}
        className="relative grid gap-[2px] text-s-xs"
        style={{ gridTemplateColumns: `2.5rem repeat(${hours.length}, minmax(0, 1fr))` }}
        onMouseLeave={() => setHover(null)}
      >
        <span aria-hidden="true" />
        {hours.map((h) => (
          <span key={h} aria-hidden="true" className="text-center text-muted tabular">
            {h}
          </span>
        ))}
        {weekdays.map((w) => (
          <Fragment key={w.key}>
            <span aria-hidden="true" className="self-center text-muted">
              {w.label}
            </span>
            {hours.map((h) => {
              const cell = find(w.key, h)
              const value = load(cell)
              return (
                <span
                  key={h}
                  aria-hidden="true"
                  onMouseEnter={() => setHover(cell ?? null)}
                  className="h-6 rounded-[2px] border border-rule"
                  style={{ background: value === 0 ? 'transparent' : steps[Math.min(steps.length - 1, Math.floor((value / max) * steps.length))] }}
                />
              )
            })}
          </Fragment>
        ))}
        {hover && (
          <p aria-hidden="true" className="pointer-events-none absolute -top-1 right-0 -translate-y-full rounded-sm border border-rule bg-paper px-2 py-1 shadow-[var(--overlay-shadow)] tabular">
            {hover.weekday} {hover.hour}:00 · {hover.covers} covers · {hover.orders} orders
          </p>
        )}
      </div>
      <p aria-hidden="true" className="flex items-center gap-1 text-s-xs text-muted">
        Fewer
        {steps.map((s) => (
          <span key={s} className="h-2.5 w-4 rounded-[2px]" style={{ background: s }} />
        ))}
        More
      </p>
    </figure>
  )
}

export function HoursTable({ cells }: { cells: Cell[] }) {
  return (
    <table aria-label="Busiest hours" className="tabular w-full border-collapse text-left text-s-sm">
      <thead className="border-b border-rule text-s-xs text-muted">
        <tr>
          <th scope="col" className="py-1 font-medium">Weekday</th>
          <th scope="col" className="py-1 pl-3 text-right font-medium">Hour</th>
          <th scope="col" className="py-1 pl-3 text-right font-medium">Covers</th>
          <th scope="col" className="py-1 pl-3 text-right font-medium">Orders</th>
        </tr>
      </thead>
      <tbody>
        {[...cells].sort((a, b) => b.covers + b.orders - (a.covers + a.orders)).map((c) => (
          <tr key={`${c.weekday}-${c.hour}`} className="border-b border-rule">
            <td className="py-1 capitalize">{c.weekday}</td>
            <td className="py-1 pl-3 text-right">{c.hour}:00</td>
            <td className="py-1 pl-3 text-right">{c.covers}</td>
            <td className="py-1 pl-3 text-right">{c.orders}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
