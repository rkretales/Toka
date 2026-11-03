import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../../app/api'
import { formatMoney, todayIn } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { ReportsNav } from './ReportsNav'

type MenuClass = 'star' | 'ploughhorse' | 'puzzle' | 'dog'

type EngineeredDish = { dishId: string; name: string; units: number; popularityPercent: number; averageMargin: number | null; class: MenuClass | null }

type Section = { sectionId: string; name: string; averagePopularityPercent: number; averageMargin: number | null; dishes: EngineeredDish[] }

type Report = { currency: string; from: string; to: string; sections: Section[] }

const classes: Record<MenuClass, { label: string; advice: string }> = {
  star: { label: 'Star', advice: 'Popular and profitable: keep it prominent.' },
  ploughhorse: { label: 'Ploughhorse', advice: 'Popular but thin: look at the recipe cost or the price.' },
  puzzle: { label: 'Puzzle', advice: 'Profitable but rarely chosen: reposition or describe it better.' },
  dog: { label: 'Dog', advice: 'Neither: consider taking it off.' },
}

const size = { width: 100, height: 64 }

/** R46: each Dish against its Menu Section's even share of units and its average margin per portion. */
export function MenuEngineeringPage() {
  const restaurant = useRestaurant()
  const today = restaurant.data ? todayIn(restaurant.data.timeZone) : ''
  const report = useQuery({
    queryKey: ['staff', 'reports', 'menu-engineering', today],
    queryFn: () => api<Report>('/api/staff/reports/menu-engineering'),
    enabled: today !== '',
  })
  const [chosen, setChosen] = useState<string | null>(null)
  const [hover, setHover] = useState<EngineeredDish | null>(null)

  const section = report.data?.sections.find((s) => s.sectionId === chosen) ?? report.data?.sections[0]
  const money = (amount: number) => formatMoney({ amount, currency: report.data?.currency ?? 'EUR' }, 'en')
  const plotted = section?.dishes.filter((d) => d.averageMargin !== null) ?? []
  const maxX = Math.max(section?.averagePopularityPercent ?? 0, ...plotted.map((d) => d.popularityPercent)) * 1.1 || 1
  // The margin axis runs below zero when a dish loses money on every portion.
  const margins = [...plotted.map((d) => d.averageMargin as number), section?.averageMargin ?? 0, 0]
  const maxY = Math.max(...margins) * 1.1 || 1
  const minY = Math.min(...margins) * 1.1
  const x = (v: number) => (v / maxX) * size.width
  const y = (v: number) => size.height - ((v - minY) / (maxY - minY)) * size.height

  return (
    <div className="space-y-6">
      <ReportsNav />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-s-xl font-semibold">Menu engineering</h1>
          <p className="text-muted">
            The last 28 days{report.data && `, ${report.data.from} to ${report.data.to}`}. Margin is net price minus the cost snapshot, per portion.
          </p>
        </div>
        {report.data && report.data.sections.length > 0 && (
          <label className="text-s-xs">
            <span className="block font-medium">Section</span>
            <select value={section?.sectionId} onChange={(e) => setChosen(e.target.value)} className="mt-1 h-8 rounded-sm border border-rule bg-paper px-2">
              {report.data.sections.map((s) => (
                <option key={s.sectionId} value={s.sectionId}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {report.isError && <p role="alert">Menu engineering could not be loaded.</p>}
      {report.data?.sections.length === 0 && <p className="text-muted">No dishes were sold in this period.</p>}
      {section && (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <figure className="space-y-2 rounded-sm bg-surface p-4">
            <div className="relative pb-5 pl-10">
              <svg
                role="img"
                aria-label={`${section.name}: ${section.dishes.length} dishes plotted by popularity and margin. ${(['star', 'ploughhorse', 'puzzle', 'dog'] as const).map((c) => `${section.dishes.filter((d) => d.class === c).length} ${classes[c].label.toLowerCase()}s`).join(', ')}.`}
                viewBox={`-2 -2 ${size.width + 4} ${size.height + 4}`}
                className="w-full overflow-visible"
                onMouseLeave={() => setHover(null)}
              >
                <line x1={x(section.averagePopularityPercent)} x2={x(section.averagePopularityPercent)} y1={0} y2={size.height} stroke="var(--muted)" strokeWidth={0.3} strokeDasharray="1.2 1" />
                {section.averageMargin !== null && <line x1={0} x2={size.width} y1={y(section.averageMargin)} y2={y(section.averageMargin)} stroke="var(--muted)" strokeWidth={0.3} strokeDasharray="1.2 1" />}
                <line x1={0} x2={size.width} y1={y(0)} y2={y(0)} stroke="var(--muted)" strokeWidth={0.3} />
                <line x1={0} x2={0} y1={0} y2={size.height} stroke="var(--muted)" strokeWidth={0.3} />
                <g className="fill-muted" fontSize={3.2}>
                  <text x={size.width - 1} y={3} textAnchor="end">Stars</text>
                  <text x={1} y={3}>Puzzles</text>
                  <text x={size.width - 1} y={size.height - 1.5} textAnchor="end">Ploughhorses</text>
                  <text x={1} y={size.height - 1.5}>Dogs</text>
                </g>
                {plotted.map((d) => (
                  <circle
                    key={d.dishId}
                    cx={x(d.popularityPercent)}
                    cy={y(d.averageMargin as number)}
                    r={hover?.dishId === d.dishId ? 1.8 : 1.3}
                    fill="var(--series-1)"
                    stroke="var(--surface)"
                    strokeWidth={0.4}
                    onMouseEnter={() => setHover(d)}
                  />
                ))}
              </svg>
              <span aria-hidden="true" className="absolute bottom-0 left-10 text-s-xs text-muted">
                Popularity, share of units →
              </span>
              <span aria-hidden="true" className="absolute top-0 left-0 w-9 text-s-xs text-muted">
                Margin ↑
              </span>
              {hover && (
                <p aria-hidden="true" className="pointer-events-none absolute top-0 right-0 rounded-sm border border-rule bg-paper px-2 py-1 text-s-xs shadow-[var(--overlay-shadow)] tabular">
                  {hover.name} · {hover.units} sold · {hover.popularityPercent.toFixed(1)}% · {money(hover.averageMargin ?? 0)} margin
                </p>
              )}
            </div>
            <figcaption className="text-s-xs text-muted">
              Dashed lines: an even share ({section.averagePopularityPercent.toFixed(1)}%) and the section&apos;s average margin ({section.averageMargin === null ? '—' : money(section.averageMargin)}).
            </figcaption>
          </figure>

          <section className="space-y-2">
            <table aria-label={`${section.name} dishes`} className="tabular w-full border-collapse text-left text-s-sm">
              <thead className="border-b border-rule text-s-xs text-muted">
                <tr>
                  <th scope="col" className="py-1 font-medium">Dish</th>
                  <th scope="col" className="py-1 pl-3 text-right font-medium">Sold</th>
                  <th scope="col" className="py-1 pl-3 text-right font-medium">Share</th>
                  <th scope="col" className="py-1 pl-3 text-right font-medium">Margin</th>
                  <th scope="col" className="py-1 pl-4 font-medium">Class</th>
                </tr>
              </thead>
              <tbody>
                {section.dishes.map((d) => (
                  <tr key={d.dishId} className="border-b border-rule">
                    <td className="py-1">{d.name}</td>
                    <td className="py-1 pl-3 text-right">{d.units}</td>
                    <td className="py-1 pl-3 text-right">{d.popularityPercent.toFixed(1)}%</td>
                    <td className="py-1 pl-3 text-right">{d.averageMargin === null ? '—' : money(d.averageMargin)}</td>
                    <td className="py-1 pl-4">{d.class ? classes[d.class].label : section.dishes.length < 2 ? 'Only dish in section' : 'No recipe cost'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="grid grid-cols-[7rem_1fr] gap-y-1 text-s-xs">
              {(Object.keys(classes) as MenuClass[]).map((c) => (
                <div key={c} className="contents">
                  <dt className="font-medium">{classes[c].label}</dt>
                  <dd className="text-muted">{classes[c].advice}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      )}
    </div>
  )
}
