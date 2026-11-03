import { useState } from 'react'
import { formatMoney } from '../../app/format'
import { channels, type DayRevenue } from './reportsApi'

const height = 180
const gap = 2

const shortDate = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(`${iso}T12:00:00`))

/**
 * Net revenue per day as bars stacked by Channel, in the fixed Channel order. Thin bars with 2px
 * gaps, a recessive baseline and three gridlines; hovering a day shows its breakdown.
 */
export function RevenueChart({ days, currency }: { days: DayRevenue[]; currency: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const totals = days.map((d) => d.dineIn + d.delivery + d.takeaway + d.catering)
  const max = Math.max(1, ...totals)
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const slot = 100 / Math.max(days.length, 1)
  const money = (amount: number) => formatMoney({ amount, currency }, 'en')
  const y = (v: number) => height - (v / top) * height
  const busiest = totals.indexOf(Math.max(...totals))

  return (
    <figure className="space-y-2">
      <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-s-xs">
        {channels.map((c) => (
          <li key={c.key} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[2px]" style={{ background: c.color }} />
            {c.label}
          </li>
        ))}
      </ul>
      <div className="relative">
        <svg
          role="img"
          aria-label={`Net revenue by day and channel, ${shortDate(days[0]?.date ?? '')} to ${shortDate(days.at(-1)?.date ?? '')}. Busiest day ${shortDate(days[busiest]?.date ?? '')} at ${money(totals[busiest] ?? 0)}.`}
          viewBox={`0 0 100 ${height}`}
          preserveAspectRatio="none"
          className="h-[180px] w-full overflow-visible"
          onMouseLeave={() => setHover(null)}
        >
          {[1, 2, 3].map((n) => n * step <= top && <line key={n} x1={0} x2={100} y1={y(n * step)} y2={y(n * step)} stroke="var(--rule)" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
          {days.map((d, i) => {
            let base = height
            return (
              <g key={d.date} onMouseEnter={() => setHover(i)}>
                <rect x={i * slot} width={slot} y={0} height={height} fill="transparent" />
                {channels.map((c) => {
                  const value = d[c.key]
                  if (value <= 0) return null
                  const h = (value / top) * height
                  base -= h
                  return <rect key={c.key} x={i * slot + slot * 0.18} width={slot * 0.64} y={base} height={Math.max(h - gap, 0.5)} fill={c.color} rx={0.6} opacity={hover === null || hover === i ? 1 : 0.55} />
                })}
              </g>
            )
          })}
          <line x1={0} x2={100} y1={height} y2={height} stroke="var(--muted)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        </svg>
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 -right-1 flex translate-x-full flex-col justify-between text-s-xs text-muted tabular">
          <span>{money(top)}</span>
          <span>0</span>
        </div>
        {hover !== null && days[hover] && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 z-10 min-w-40 -translate-y-full rounded-sm border border-rule bg-paper p-2 text-s-xs shadow-[var(--overlay-shadow)]"
            style={{ left: `clamp(0%, ${(hover + 0.5) * slot}%, calc(100% - 10rem))` }}
          >
            <p className="font-semibold">{shortDate(days[hover].date)}</p>
            {channels.map((c) => (
              <p key={c.key} className="flex justify-between gap-3 tabular">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px]" style={{ background: c.color }} />
                  {c.label}
                </span>
                {money(days[hover][c.key])}
              </p>
            ))}
            <p className="mt-1 flex justify-between border-t border-rule pt-1 font-medium tabular">
              <span>Total</span>
              {money(totals[hover])}
            </p>
          </div>
        )}
      </div>
      <div aria-hidden="true" className="flex justify-between text-s-xs text-muted">
        <span>{shortDate(days[0]?.date ?? '')}</span>
        <span>{shortDate(days.at(-1)?.date ?? '')}</span>
      </div>
    </figure>
  )
}

export function RevenueTable({ days, currency }: { days: DayRevenue[]; currency: string }) {
  const money = (amount: number) => formatMoney({ amount, currency }, 'en')
  return (
    <table aria-label="Net revenue by day and channel" className="tabular w-full border-collapse text-left text-s-sm">
      <thead className="border-b border-rule text-s-xs text-muted">
        <tr>
          <th scope="col" className="py-1 font-medium">Day</th>
          {channels.map((c) => (
            <th key={c.key} scope="col" className="py-1 pl-3 text-right font-medium">
              {c.label}
            </th>
          ))}
          <th scope="col" className="py-1 pl-3 text-right font-medium">Total</th>
        </tr>
      </thead>
      <tbody>
        {days.map((d) => (
          <tr key={d.date} className="border-b border-rule">
            <th scope="row" className="py-1 font-normal">
              {shortDate(d.date)}
            </th>
            {channels.map((c) => (
              <td key={c.key} className="py-1 pl-3 text-right">
                {money(d[c.key])}
              </td>
            ))}
            <td className="py-1 pl-3 text-right font-medium">{money(d.dineIn + d.delivery + d.takeaway + d.catering)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** A round gridline step (1, 2 or 5 × a power of ten) giving about three lines. */
function niceStep(max: number) {
  const raw = max / 3
  const power = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? power * 10
}
