export type Room = 'dining' | 'counter' | 'tatami'

const frame = { fill: 'var(--paper)', stroke: 'var(--ink)', strokeWidth: 1, strokeLinejoin: 'round' as const }
const hairline = { fill: 'none', stroke: 'var(--muted)', strokeWidth: 0.85, strokeLinecap: 'round' as const }

/** A table for four from above: two settings laid, chopsticks to the right of each plate. */
function Dining() {
  return (
    <>
      {[28, 48].map((x) => (
        <g key={x}>
          <rect x={x} y={7} width={12} height={5} rx={1.5} {...hairline} />
          <rect x={x} y={52} width={12} height={5} rx={1.5} {...hairline} />
        </g>
      ))}
      <rect x={20} y={16} width={48} height={32} rx={2} {...frame} />
      {[33, 55].map((x) => (
        <g key={x}>
          <circle cx={x} cy={32} r={6.5} {...frame} strokeWidth={0.8} />
          <circle cx={x} cy={32} r={3.6} {...hairline} />
          <path d={`M${x + 9} 27V37M${x + 10.6} 27V37`} {...hairline} />
        </g>
      ))}
      <circle cx={44} cy={22} r={1.8} fill="var(--shu)" />
    </>
  )
}

/** The hinoki counter: one bar, the chef's board behind it, eight seats in front. */
function Counter() {
  return (
    <>
      <rect x={36} y={9} width={16} height={7} rx={1} fill="var(--shu)" />
      <rect x={6} y={22} width={76} height={13} rx={1.5} {...frame} />
      <path d="M10 26.5H78M10 30.5H78" {...hairline} opacity={0.85} />
      {Array.from({ length: 8 }, (_, seat) => (
        <circle key={seat} cx={11.1 + seat * 9.4} cy={47} r={3.3} {...frame} strokeWidth={0.8} />
      ))}
    </>
  )
}

/** A six-mat room: the mats laid as they are in a tatami room, a low table at the centre. */
function Tatami() {
  return (
    <>
      <rect x={10} y={6.5} width={68} height={51} {...frame} />
      <path d="M10 23.5H78M44 6.5V23.5M27 23.5V57.5M61 23.5V57.5M27 40.5H61" {...hairline} stroke="var(--ink)" opacity={0.75} />
      <rect x={35} y={34} width={18} height={13} rx={1} {...frame} strokeWidth={0.8} />
      <circle cx={44} cy={40.5} r={1.8} fill="var(--shu)" />
    </>
  )
}

const drawings = { dining: Dining, counter: Counter, tatami: Tatami }

/** A small plan of one of the three places to dine, drawn in the page's ink with one shu mark. */
export function RoomVignette({ room, className }: { room: Room; className?: string }) {
  const Drawing = drawings[room]
  return (
    <svg aria-hidden="true" viewBox="0 0 88 64" className={className}>
      <Drawing />
    </svg>
  )
}
