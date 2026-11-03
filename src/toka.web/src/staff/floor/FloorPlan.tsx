import type { FloorBooking, FloorResource } from './floorApi'

type TableState = { label: string; tone: 'busy' | 'next' | 'free' }

/** What each Table is doing: who is on it now, else who is next, else free. */
function stateOf(code: string, bookings: FloorBooking[]): TableState {
  const onTable = bookings.filter((b) => b.tables.includes(code))
  const now = onTable.find((b) => b.status === 'seated' || b.status === 'arrived')
  if (now) return { label: `${now.status}, ${now.guestName} (${now.partySize})`, tone: 'busy' }
  const next = onTable.filter((b) => b.status === 'confirmed').sort((a, b) => a.localTime.localeCompare(b.localTime))[0]
  if (next) return { label: `next ${next.localTime}, ${next.guestName} (${next.partySize})`, tone: 'next' }
  return { label: 'free', tone: 'free' }
}

const fills = { busy: 'var(--ink)', next: 'var(--surface)', free: 'var(--paper)' }
const texts = { busy: 'var(--paper)', next: 'var(--ink)', free: 'var(--muted)' }

/**
 * The room drawn to scale, with a text list beside it saying the same thing: the drawing is for
 * a glance, the list for screen readers and for anyone who reads faster than they look.
 */
export function FloorPlan({ resources, bookings }: { resources: FloorResource[]; bookings: FloorBooking[] }) {
  const states = new Map(resources.map((r) => [r.code, stateOf(r.code, bookings)]))
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_16rem]">
      <svg role="img" aria-label="Floor plan of the dining room and tatami rooms" viewBox="0 0 100 60" className="w-full rounded-sm border border-rule bg-paper">
        {resources.map((r) => {
          const state = states.get(r.code)!
          return (
            <g key={r.id}>
              <rect
                x={r.x}
                y={r.y}
                width={r.width}
                height={r.height}
                rx={r.area === 'tatami-room' ? 0.5 : 1}
                fill={fills[state.tone]}
                stroke="var(--ink)"
                strokeWidth={0.3}
                strokeDasharray={state.tone === 'next' ? '1 0.6' : undefined}
              />
              <text x={r.x + r.width / 2} y={r.y + r.height / 2} textAnchor="middle" dominantBaseline="middle" fontSize={2.6} fill={texts[state.tone]}>
                {r.code}
              </text>
            </g>
          )
        })}
      </svg>
      <ul aria-label="Tables" className="tabular divide-y divide-rule text-s-xs">
        {resources.map((r) => (
          <li key={r.id} className="py-1">{`${r.code}: ${states.get(r.code)!.label}`}</li>
        ))}
      </ul>
    </div>
  )
}
