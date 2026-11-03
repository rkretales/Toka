import { ArrowDownRight, ArrowRight, ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import { formatMoney, todayIn } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { statusLabels } from '../catering/cateringAdminApi'
import { HoursHeatmap, HoursTable } from './HoursHeatmap'
import { ReportsNav } from './ReportsNav'
import { useOverview, type OverviewFigures, type TopDish } from './reportsApi'
import { RevenueChart, RevenueTable } from './RevenueChart'

const presets = [7, 28, 90]

const shiftDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

type Measure = 'money' | 'count' | 'percent'

/** The Manager's overview (R44, R45): net figures for a period, each against the period before it. */
export function OverviewPage() {
  const restaurant = useRestaurant()
  const today = restaurant.data ? todayIn(restaurant.data.timeZone) : ''
  const [range, setRange] = useState<{ days: number } | { from: string; to: string }>({ days: 28 })
  const to = 'days' in range ? today : range.to
  const from = 'days' in range ? (today ? shiftDays(today, -(range.days - 1)) : '') : range.from
  const overview = useOverview(from, to)
  const [revenueAsTable, setRevenueAsTable] = useState(false)
  const [hoursAsTable, setHoursAsTable] = useState(false)

  const days = from && to ? Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1 : 0
  const currency = overview.data?.currency ?? 'EUR'
  const money = (amount: number) => formatMoney({ amount, currency }, 'en')

  return (
    <div className="space-y-6">
      <ReportsNav />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-s-xl font-semibold">Overview</h1>
          <p className="text-muted">Net of VAT. Compared with the previous {days} days.</p>
        </div>
        <div role="group" aria-label="Period" className="flex flex-wrap items-end gap-2 text-s-xs">
          {presets.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={'days' in range && range.days === n}
              onClick={() => setRange({ days: n })}
              className="h-8 rounded-sm border border-rule px-3 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
            >
              Last {n} days
            </button>
          ))}
          <label className="ml-2">
            <span className="block font-medium">From</span>
            <input type="date" value={from} max={to} onChange={(e) => e.target.value && setRange({ from: e.target.value, to })} className="mt-1 h-8 rounded-sm border border-rule bg-paper px-2" />
          </label>
          <label>
            <span className="block font-medium">To</span>
            <input type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setRange({ from, to: e.target.value })} className="mt-1 h-8 rounded-sm border border-rule bg-paper px-2" />
          </label>
        </div>
      </header>

      {overview.isError && <p role="alert">The overview could not be loaded.</p>}
      {overview.isPending && <p className="text-muted">Loading the overview…</p>}
      {overview.data && (
        <>
          <section aria-label="Key figures" className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Tile label="Net revenue" measure="money" pick={(f) => f.netRevenue} data={overview.data} days={days} />
            <Tile label="Covers" measure="count" pick={(f) => f.covers} data={overview.data} days={days} />
            <Tile label="Spend per cover" measure="money" pick={(f) => f.spendPerCover} data={overview.data} days={days} />
            <Tile label="Average order value" measure="money" pick={(f) => f.averageOrderValue} data={overview.data} days={days} />
            <Tile label="Food cost" measure="percent" pick={(f) => f.foodCostPercent} data={overview.data} days={days} />
            <Tile label="No-show rate" measure="percent" pick={(f) => f.noShowRate} data={overview.data} days={days} />
            <Tile label="Repeat guests" measure="percent" pick={(f) => f.repeatGuestRate} data={overview.data} days={days} />
            <Tile label="Quote conversion" measure="percent" pick={(f) => f.quoteConversionRate} data={overview.data} days={days} />
          </section>

          <section aria-labelledby="revenue-title" className="space-y-2 rounded-sm bg-surface p-4">
            <header className="flex items-baseline justify-between gap-4">
              <h2 id="revenue-title" className="text-s-base font-semibold">
                Net revenue by day
              </h2>
              <button type="button" onClick={() => setRevenueAsTable(!revenueAsTable)} className="text-s-xs underline underline-offset-2">
                {revenueAsTable ? 'Show revenue as a chart' : 'Show revenue as a table'}
              </button>
            </header>
            <div className="grid gap-6 lg:grid-cols-[1fr_14rem]">
              <div className="pr-16">{revenueAsTable ? <RevenueTable days={overview.data.current.byDay} currency={currency} /> : <RevenueChart days={overview.data.current.byDay} currency={currency} />}</div>
              <dl className="tabular space-y-1 text-s-sm">
                <dt className="text-s-xs font-semibold tracking-wide text-muted uppercase">By channel</dt>
                <Row label="Dine-in" value={money(overview.data.current.byChannel.dineIn)} />
                <Row label="Delivery" value={money(overview.data.current.byChannel.delivery)} />
                <Row label="Takeaway" value={money(overview.data.current.byChannel.takeaway)} />
                <Row label="Catering" value={money(overview.data.current.byChannel.catering)} />
                <dt className="pt-2 text-s-xs font-semibold tracking-wide text-muted uppercase">Dine-in by service</dt>
                {overview.data.current.byService.map((s) => (
                  <Row key={s.service} label={s.service} value={money(s.net)} />
                ))}
              </dl>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section aria-labelledby="hours-title" className="space-y-2 rounded-sm bg-surface p-4">
              <header className="flex items-baseline justify-between gap-4">
                <h2 id="hours-title" className="text-s-base font-semibold">
                  Busiest hours
                </h2>
                <button type="button" onClick={() => setHoursAsTable(!hoursAsTable)} className="text-s-xs underline underline-offset-2">
                  {hoursAsTable ? 'Show hours as a chart' : 'Show hours as a table'}
                </button>
              </header>
              {hoursAsTable ? <HoursTable cells={overview.data.current.busiestHours} /> : <HoursHeatmap cells={overview.data.current.busiestHours} />}
            </section>

            <section aria-labelledby="pipeline-title" className="space-y-2 rounded-sm bg-surface p-4">
              <h2 id="pipeline-title" className="text-s-base font-semibold">
                Catering pipeline
              </h2>
              <table aria-label="Catering pipeline by status" className="tabular w-full border-collapse text-left text-s-sm">
                <thead className="border-b border-rule text-s-xs text-muted">
                  <tr>
                    <th scope="col" className="py-1 font-medium">Status</th>
                    <th scope="col" className="py-1 pl-3 text-right font-medium">Events</th>
                    <th scope="col" className="py-1 pl-3 text-right font-medium">Net value</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.data.current.pipeline.map((p) => (
                    <tr key={p.status} className="border-b border-rule">
                      <td className="py-1">{statusLabels[p.status]}</td>
                      <td className="py-1 pl-3 text-right">{p.events}</td>
                      <td className="py-1 pl-3 text-right">{money(p.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {overview.data.current.pipeline.length === 0 && <p className="text-muted">No catering events in this period.</p>}
            </section>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <DishTable label="Top dishes by quantity" dishes={overview.data.current.topByQuantity} money={money} />
            <DishTable label="Top dishes by revenue" dishes={overview.data.current.topByRevenue} money={money} />
          </div>
        </>
      )}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <dd className="flex justify-between gap-2">
      <span>{label}</span>
      <span>{value}</span>
    </dd>
  )
}

/** A key figure with its change on the previous period, as words and an arrow, never colour alone. */
function Tile({ label, measure, pick, data, days }: { label: string; measure: Measure; pick: (f: OverviewFigures) => number | null; data: { currency: string; current: OverviewFigures; previous: OverviewFigures }; days: number }) {
  const now = pick(data.current)
  const before = pick(data.previous)
  const show = (v: number | null) =>
    v === null ? '—' : measure === 'money' ? formatMoney({ amount: v, currency: data.currency }, 'en') : measure === 'percent' ? `${v.toFixed(1)}%` : v.toLocaleString('en-IE')

  let change = `No figure for the previous ${days} days`
  let Arrow = ArrowRight
  if (now !== null && before !== null) {
    const delta = measure === 'percent' ? now - before : before === 0 ? (now === 0 ? 0 : null) : ((now - before) / before) * 100
    if (delta === null) change = `New: nothing in the previous ${days} days`
    else if (Math.abs(delta) < 0.05) change = `Same as the previous ${days} days`
    else {
      Arrow = delta > 0 ? ArrowUpRight : ArrowDownRight
      change = `${delta > 0 ? 'Up' : 'Down'} ${Math.abs(delta).toFixed(1)}${measure === 'percent' ? ' points' : '%'} on the previous ${days} days`
    }
  }

  return (
    <div role="group" aria-label={label} className="rounded-sm bg-surface p-3">
      <p className="text-s-xs text-muted">{label}</p>
      <p className="tabular mt-1 text-s-xl font-semibold">{show(now)}</p>
      <p className="mt-1 flex items-center gap-1 text-s-xs text-muted">
        <Arrow size={12} strokeWidth={1.5} aria-hidden="true" />
        {change}
      </p>
    </div>
  )
}

function DishTable({ label, dishes, money }: { label: string; dishes: TopDish[]; money: (n: number) => string }) {
  return (
    <section className="space-y-2 rounded-sm bg-surface p-4">
      <h2 className="text-s-base font-semibold">{label}</h2>
      <table aria-label={label} className="tabular w-full border-collapse text-left text-s-sm">
        <thead className="border-b border-rule text-s-xs text-muted">
          <tr>
            <th scope="col" className="py-1 font-medium">Dish</th>
            <th scope="col" className="py-1 pl-3 text-right font-medium">Sold</th>
            <th scope="col" className="py-1 pl-3 text-right font-medium">Net</th>
          </tr>
        </thead>
        <tbody>
          {dishes.map((d) => (
            <tr key={`${d.itemId}-${d.name}`} className="border-b border-rule">
              <td className="py-1">{d.name}</td>
              <td className="py-1 pl-3 text-right">{d.quantity}</td>
              <td className="py-1 pl-3 text-right">{money(d.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
