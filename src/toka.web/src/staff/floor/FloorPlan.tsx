import { ArrowRight } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FloorBooking, FloorResource } from './floorApi'

/** Whether a sideways-scrolling frame is wider inside than out, and whether more of it lies to the right. */
function useSidewaysScroll() {
  const frame = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState({ overflows: false, more: false })
  const measure = useCallback(() => {
    const element = frame.current
    if (!element) return
    const overflows = element.scrollWidth > element.clientWidth + 1
    const more = overflows && element.scrollLeft + element.clientWidth < element.scrollWidth - 1
    setScroll((now) => (now.overflows === overflows && now.more === more ? now : { overflows, more }))
  }, [])
  useEffect(() => {
    measure()
    if (typeof ResizeObserver === 'undefined' || !frame.current) return
    const observer = new ResizeObserver(measure)
    observer.observe(frame.current)
    return () => observer.disconnect()
  }, [measure])
  return { frame, scroll, measure }
}

type Tone = 'seated' | 'arrived' | 'next' | 'free'

type TableState = { label: string; tone: Tone; /** A second line inside the table, when there is something to say. */ detail: string }

/** What each Table is doing: who is on it now, else who is next, else free. */
function stateOf(code: string, bookings: FloorBooking[]): TableState {
  const onTable = bookings.filter((b) => b.tables.includes(code))
  const now = onTable.find((b) => b.status === 'seated') ?? onTable.find((b) => b.status === 'arrived')
  if (now) return { label: `${now.status}, ${now.guestName} (${now.partySize})`, tone: now.status === 'seated' ? 'seated' : 'arrived', detail: now.status === 'arrived' ? 'arrived' : '' }
  const next = onTable.filter((b) => b.status === 'confirmed').sort((a, b) => a.localTime.localeCompare(b.localTime))[0]
  if (next) return { label: `next ${next.localTime}, ${next.guestName} (${next.partySize})`, tone: 'next', detail: next.localTime }
  return { label: 'free', tone: 'free', detail: '' }
}

/**
 * One look per state, never colour alone: seated is solid ink; arrived is a heavy outline with the
 * word inside; booked next is dashed with the time inside; free is a light outline.
 */
const looks: Record<Tone, { fill: string; text: string; stroke: number; dash?: string; label: string }> = {
  seated: { fill: 'var(--ink)', text: 'var(--paper)', stroke: 0.3, label: 'Seated' },
  arrived: { fill: 'var(--surface)', text: 'var(--ink)', stroke: 0.9, label: 'Arrived' },
  next: { fill: 'var(--paper)', text: 'var(--ink)', stroke: 0.3, dash: '1 0.6', label: 'Booked next' },
  free: { fill: 'var(--paper)', text: 'var(--muted)', stroke: 0.2, label: 'Free' },
}

const byNumber = new Intl.Collator('en', { numeric: true })

/** The counter is one bar of eight seats sold by sitting, not a set of Tables, so it is counted rather than drawn. */
const counterSeats = 8
const areaOrder: Record<string, number> = { 'dining-room': 0, counter: 1, 'tatami-room': 2 }

/** Dining room tables first, in number order (T2 before T10), then the tatami rooms. */
const tableOrder = (a: FloorResource, b: FloorResource) => (areaOrder[a.area] ?? 9) - (areaOrder[b.area] ?? 9) || byNumber.compare(a.code, b.code)

/**
 * The room drawn to scale, with a key. A text list says the same for screen readers; sighted
 * staff get each table's party on hover, and the bookings below name everyone.
 */
export function FloorPlan({ resources, bookings }: { resources: FloorResource[]; bookings: FloorBooking[] }) {
  const { frame, scroll, measure } = useSidewaysScroll()
  const tables = [...resources].sort(tableOrder)
  const states = new Map(tables.map((r) => [r.code, stateOf(r.code, bookings)]))
  const sittings = [...new Set(bookings.filter((b) => b.area === 'counter').map((b) => b.localTime))].sort()
  const counterTaken = (time: string) =>
    bookings.filter((b) => b.area === 'counter' && b.localTime === time && b.status !== 'no-show' && b.status !== 'cancelled').reduce((sum, b) => sum + b.partySize, 0)
  return (
    <div>
      <div className="space-y-2">
        {/*
          On a phone the plan keeps a readable size and scrolls sideways rather than shrinking its
          labels. While part of it is out of view its right edge fades and a line beneath says what
          is there, so the tatami rooms are not missed.
        */}
        <div ref={frame} onScroll={measure} className={`overflow-x-auto ${scroll.more ? '[mask-image:linear-gradient(to_right,black_calc(100%-3rem),transparent)]' : ''}`}>
        <svg role="img" aria-label="Floor plan of the dining room and tatami rooms" viewBox="0 0 100 60" className="w-full max-w-[44rem] min-w-[34rem] rounded-sm border border-rule bg-paper">
          {tables.map((r) => {
            const state = states.get(r.code)!
            const look = looks[state.tone]
            const middle = r.y + r.height / 2
            return (
              <g key={r.id}>
                <title>{`${r.code}: ${state.label}`}</title>
                <rect
                  x={r.x}
                  y={r.y}
                  width={r.width}
                  height={r.height}
                  rx={r.area === 'tatami-room' ? 0.5 : 1}
                  fill={look.fill}
                  stroke={state.tone === 'free' ? 'var(--muted)' : 'var(--ink)'}
                  strokeWidth={look.stroke}
                  strokeDasharray={look.dash}
                />
                <text x={r.x + r.width / 2} y={state.detail ? middle - 1.4 : middle} textAnchor="middle" dominantBaseline="middle" fontSize={2.6} fontWeight={600} fill={look.text}>
                  {r.code}
                </text>
                {state.detail && (
                  <text x={r.x + r.width / 2} y={middle + 1.8} textAnchor="middle" dominantBaseline="middle" fontSize={2.1} fill={look.text} className="tabular">
                    {state.detail}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
        </div>
        {scroll.overflows && (
          // For sighted staff only: the list of tables below already names every table.
          <p aria-hidden="true" className={`flex items-center gap-1 text-s-xs text-muted ${scroll.more ? '' : 'invisible'}`}>
            {tables.some((r) => r.area === 'tatami-room') ? 'Scroll for the tatami rooms' : 'Scroll for more tables'}
            <ArrowRight size={14} strokeWidth={1.5} />
          </p>
        )}
        <ul aria-label="Key" className="flex flex-wrap gap-x-4 gap-y-1 text-s-xs text-muted">
          {(Object.keys(looks) as Tone[]).map((tone) => (
            <li key={tone} className="flex items-center gap-1.5">
              <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3">
                <rect x={0.75} y={0.75} width={10.5} height={10.5} rx={1.5} fill={looks[tone].fill} stroke={tone === 'free' ? 'var(--muted)' : 'var(--ink)'} strokeWidth={tone === 'arrived' ? 2 : 1} strokeDasharray={looks[tone].dash ? '2 1.5' : undefined} />
              </svg>
              {looks[tone].label}
            </li>
          ))}
        </ul>
        {sittings.length > 0 && (
          <p className="tabular text-s-xs">
            <span className="font-semibold">Counter</span>
            {sittings.map((time) => ` · ${time}: ${counterTaken(time)} of ${counterSeats} seats`).join('')}
          </p>
        )}
      </div>
      <ul aria-label="Tables" className="sr-only">
        {tables.map((r) => (
          <li key={r.id} className="py-1">
            <span className="font-semibold">{r.code}</span>
            {`: ${states.get(r.code)!.label}`}
          </li>
        ))}
      </ul>
    </div>
  )
}
