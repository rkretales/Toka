import { useState } from 'react'
import { formatDate, weekdayOf } from '../../app/dates'
import { formatMoney } from '../../app/format'
import { channels, type DayRevenue } from './reportsApi'

const height = 180
const gap = 2

const shortDate = (iso: string) => (iso ? formatDate(iso, 'en-GB', { day: 'numeric', month: 'short' }) : '')

/**
 * Net revenue per day as bars stacked by Channel, in the fixed Channel order. Thin bars with 2px
 * gaps, a recessive baseline and three gridlines, each labelled in whole amounts (€5k, not
 * €5,000.00); the days are ticked by week (by day for a short period). Hovering a day shows its
 * breakdown, and the table view has every figure.
 */
export function RevenueChart({ days, currency }: { days: DayRevenue[]; currency: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const totals = days.map((d) => d.dineIn + d.delivery + d.takeaway + d.catering)
  const max = Math.max(1, ...totals)
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const slot = 100 / Math.max(days.length, 1)
  const money = (amount: number) => formatMoney({ amount, currency }, 'en')
  const axisMoney = new Intl.NumberFormat('en-GB', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 })
  const y = (v: number) => height - (v / top) * height
  const busiest = totals.indexOf(Math.max(...totals))
  const gridlines = [1, 2, 3].map((n) => n * step).filter((v) => v <= top)

  // Every day for a fortnight or less, otherwise every Monday; at most about six labels, so they
  // never crowd on a phone.
  const ticks = days.length <= 14 ? days.map((_, i) => i) : days.flatMap((d, i) => (weekdayOf(d.date) === 0 ? [i] : []))
  const labelEvery = Math.max(1, Math.ceil(ticks.length / 6))
  const centre = (i: number) => (i + 0.5) * slot

  return (
    <figure className="space-y-2">
      <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-s-xs">
        {channels.map((c) => (
          <li key={c.key} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: c.color }} />
            {c.label}
          </li>
        ))}
      </ul>
      <div className="relative pt-2 pl-11">
        <div aria-hidden="true" className="pointer-events-none absolute top-2 bottom-0 left-0 w-9 text-right text-s-xs text-muted tabular">
          {[0, ...gridlines].map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2 leading-none" style={{ top: `${(y(v) / height) * 100}%` }}>
              {axisMoney.format(v)}
            </span>
          ))}
        </div>
        <svg
          role="img"
          aria-label={`Net revenue by day and channel, ${shortDate(days[0]?.date ?? '')} to ${shortDate(days.at(-1)?.date ?? '')}. Busiest day ${shortDate(days[busiest]?.date ?? '')} at ${money(totals[busiest] ?? 0)}.`}
          viewBox={`0 0 100 ${height}`}
          preserveAspectRatio="none"
          className="block h-[180px] w-full overflow-visible"
          onMouseLeave={() => setHover(null)}
        >
          {gridlines.map((v) => (
            <line key={v} x1={0} x2={100} y1={y(v)} y2={y(v)} stroke="var(--rule)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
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
          {ticks.map((i) => (
            <line key={i} x1={centre(i)} x2={centre(i)} y1={height} y2={height + 4} stroke="var(--muted)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {hover !== null && days[hover] && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 z-10 min-w-40 -translate-y-full rounded-sm border border-transparent bg-paper p-2 text-s-xs shadow-[var(--overlay-shadow)]"
            // The bars start after the 2.75rem axis gutter.
            style={{ left: `clamp(0%, calc(2.75rem + (100% - 2.75rem) * ${centre(hover) / 100}), calc(100% - 10rem))` }}
          >
            <p className="font-semibold">{shortDate(days[hover].date)}</p>
            {channels.map((c) => (
              <p key={c.key} className="flex justify-between gap-3 tabular">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-sm" style={{ background: c.color }} />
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
      <div aria-hidden="true" className="relative ml-11 h-5 text-s-xs text-muted">
        {ticks
          .filter((_, n) => n % labelEvery === 0)
          .map((i) => {
            const x = centre(i)
            // Labels at the very ends line up with the edge instead of hanging off it.
            const shift = x < 6 ? '' : x > 94 ? '-translate-x-full' : '-translate-x-1/2'
            return (
              <span key={i} className={`absolute top-1 whitespace-nowrap ${shift}`} style={{ left: `${x}%` }}>
                {shortDate(days[i].date)}
              </span>
            )
          })}
      </div>
    </figure>
  )
}

export function RevenueTable({ days, currency }: { days: DayRevenue[]; currency: string }) {
  const money = (amount: number) => formatMoney({ amount, currency }, 'en')
  return (
    <table aria-label="Net revenue by day and channel" className="tabular w-full border-collapse text-left">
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
            <th scope="row" className="py-1 font-normal whitespace-nowrap">
              {shortDate(d.date)}
            </th>
            {channels.map((c) => (
              <td key={c.key} className="py-1 pl-3 text-right whitespace-nowrap">
                {money(d[c.key])}
              </td>
            ))}
            <td className="py-1 pl-3 text-right font-medium whitespace-nowrap">{money(d.dineIn + d.delivery + d.takeaway + d.catering)}</td>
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
