import { ArrowRight } from 'lucide-react'
import { useSidewaysScroll } from '../ui/useSidewaysScroll'
import { familyName } from './familyName'
import { counterSeats, counterSittings, counterStoolTones, type FloorBooking, type FloorResource, type FloorTone } from './floorApi'

type Tone = FloorTone

type TableState = {
  label: string
  tone: Tone
  /** A second line inside the table, when there is something to say. */
  detail: string
  /** The party on the table or due at it, if any. */
  party: FloorBooking | null
}

/** What each Table is doing: who is on it now, else who is next, else free. */
function stateOf(code: string, bookings: FloorBooking[], clock: string | null): TableState {
  const onTable = bookings.filter((b) => b.tables.includes(code))
  const now = onTable.find((b) => b.status === 'seated') ?? onTable.find((b) => b.status === 'arrived')
  if (now) return { label: `${now.status}, ${now.guestName} (${now.partySize})`, tone: now.status === 'seated' ? 'seated' : 'arrived', detail: now.status === 'arrived' ? 'Arrived' : '', party: now }
  const next = onTable.filter((b) => b.status === 'confirmed').sort((a, b) => a.localTime.localeCompare(b.localTime))[0]
  // On today's floor, a booking whose time has passed with nobody arrived is late: said inside the table.
  if (next && clock && next.localTime < clock) return { label: `late, booked ${next.localTime}, ${next.guestName} (${next.partySize})`, tone: 'late', detail: 'Late', party: next }
  if (next) return { label: `next ${next.localTime}, ${next.guestName} (${next.partySize})`, tone: 'next', detail: next.localTime, party: next }
  return { label: 'free', tone: 'free', detail: '', party: null }
}

/**
 * One look per state, never colour alone: seated is solid ink; arrived is a heavy amber ring on an
 * amber tint with the word inside (`warning`, the house's colour for waiting: 4.0:1 against the
 * room and 3.8:1 against its own tint), so a party waiting to be seated is found first; booked
 * next is dashed with the time inside; late is dashed in the error colour with the word inside;
 * free is a light outline with its seat count. Red is on the plan only where something has gone
 * wrong: a solid amber ring and a dashed red one are never taken for each other.
 */
const looks: Record<Tone, { fill: string; text: string; edge: string; stroke: number; dash?: string; label: string; /** The same look as a swatch in the key. */ swatch: string }> = {
  seated: { fill: 'var(--ink)', text: 'var(--paper)', edge: 'var(--ink)', stroke: 0.3, label: 'Seated', swatch: 'border border-ink bg-ink' },
  arrived: { fill: 'var(--warning-soft)', text: 'var(--ink)', edge: 'var(--warning)', stroke: 0.9, label: 'Arrived', swatch: 'border-2 border-warning bg-warning-soft' },
  next: { fill: 'var(--raised)', text: 'var(--ink)', edge: 'var(--ink)', stroke: 0.35, dash: '1.1 0.7', label: 'Booked next', swatch: 'border border-dashed border-ink bg-raised' },
  late: { fill: 'var(--error-soft)', text: 'var(--ink)', edge: 'var(--error)', stroke: 0.6, dash: '1.1 0.7', label: 'Late', swatch: 'border border-dashed border-error bg-error-soft' },
  free: { fill: 'var(--raised)', text: 'var(--muted)', edge: 'var(--muted)', stroke: 0.25, label: 'Free', swatch: 'border border-muted bg-raised' },
}

const byNumber = new Intl.Collator('en', { numeric: true })

const areaOrder: Record<string, number> = { 'dining-room': 0, counter: 1, 'tatami-room': 2 }

/** Dining room tables first, in number order (T2 before T10), then the tatami rooms. */
const tableOrder = (a: FloorResource, b: FloorResource) => (areaOrder[a.area] ?? 9) - (areaOrder[b.area] ?? 9) || byNumber.compare(a.code, b.code)

/** How wide a line sets in the plan's units, near enough to know whether it fits its table (the sans' own advances, rounded). */
function widthOf(text: string, size: number) {
  let ems = 0
  for (const ch of text) {
    if (ch === ' ') ems += 0.24
    else if (/[·.,:'’/]/.test(ch)) ems += 0.3
    else if (/[ijlI]/.test(ch)) ems += 0.28
    else if (/[frt]/.test(ch)) ems += 0.38
    else if (/[mwMW…]/.test(ch)) ems += 0.88
    else if (/[A-Z0-9]/.test(ch)) ems += 0.63
    else if (ch > '\u2e7f') ems += 1
    else ems += 0.57
  }
  return ems * size
}

/** The smallest a party's line is set before its size is dropped: still read at arm's length. */
const smallestName = 1.45

/**
 * The party as its table says it: the family name and the party's size, on every table that can
 * hold both, set a little smaller on a small table rather than losing the size. Only when even
 * that does not fit does the name stand alone (its filled chairs already count the guests), and a
 * name is cut with an ellipsis only when nothing else fits.
 */
function nameOn(party: FloorBooking, room: number, size: number): { text: string; size: number } {
  const surname = familyName(party.guestName)
  const sized = `${surname} · ${party.partySize}`
  for (let step = 0; size - step * 0.05 >= smallestName - 0.001; step++) {
    const at = Math.round((size - step * 0.05) * 100) / 100
    if (widthOf(sized, at) <= room) return { text: sized, size: at }
  }
  const fits = (text: string) => widthOf(text, size) <= room
  if (fits(surname)) return { text: surname, size }
  for (let keep = surname.length - 1; keep > 1; keep--) {
    const cut = `${surname.slice(0, keep).trimEnd()}…`
    if (fits(cut)) return { text: cut, size }
  }
  return { text: `${surname.slice(0, 1)}…`, size }
}

// Drawing measures, in the plan's own units (a two-top is 8 wide).
const pad = 3
const labelBand = 3.4
const tatamiShift = 5
const counterWidth = 28
/** A dining table is drawn a little deeper than its footprint, so three lines sit inside it with air above and below. */
const tableGrow = 0.6
/** A two-top is drawn a little wider than its footprint, so its party's name and size fit inside it as on every larger table. */
const smallTable = 10
const smallTableGrow = 1.25
const zoneLabel = { fontSize: 1.85, fill: 'var(--muted)', letterSpacing: '0.12em', fontWeight: 500 }

type Box = { x0: number; y0: number; x1: number; y1: number }
const boxOf = (list: FloorResource[]): Box | null =>
  list.length === 0 ? null : { x0: Math.min(...list.map((r) => r.x)), y0: Math.min(...list.map((r) => r.y)), x1: Math.max(...list.map((r) => r.x + r.width)), y1: Math.max(...list.map((r) => r.y + r.height)) }

/**
 * The room drawn as an architect's plan, with a key: each area in its own frame, tables with a
 * chair for every seat (filled for the guests at them), the tatami rooms behind shoji with their
 * mats, and the counter as a bar with a seat for each of its eight places at every sitting. A text
 * list says the same for screen readers; sighted staff get each table's party on hover, and the
 * bookings below name everyone.
 */
export function FloorPlan({ resources, bookings, now = null }: { resources: FloorResource[]; bookings: FloorBooking[]; /** The restaurant's time, on today's floor only: what makes a booking late. */ now?: string | null }) {
  const { frame, scroll, measure } = useSidewaysScroll()
  // The tatami rooms stand a little apart from the dining room, so each area has a frame of its own.
  const tables = [...resources].sort(tableOrder).map((r) => (r.area === 'tatami-room' ? { ...r, x: r.x + tatamiShift } : r))
  const states = new Map(tables.map((r) => [r.code, stateOf(r.code, bookings, now)]))
  // The counter is one bar of eight stools: the plan seats the sitting that is on (the last to have
  // started, else the first of the day) and names the others beside the bar; the panel lists every one.
  const sittings = counterSittings(bookings)
  const onNow = (now ? sittings.findLast((s) => s.time <= now) : undefined) ?? sittings[0]
  const others = sittings.filter((s) => s !== onNow).slice(0, 3)
  // A stool for every guest of the sitting that is on, in the look of their booking: the same key as the tables.
  const stools: Tone[] = onNow ? counterStoolTones(bookings, onNow.time, now) : []
  // What the host must act on at the counter is also said in words beside the bar, never by a stool's colour alone.
  const waitingAtCounter = (['late', 'arrived'] as const).map((tone) => ({ tone, seats: stools.filter((stool) => stool === tone).length })).find((group) => group.seats > 0)

  const dining = boxOf(tables.filter((r) => r.area !== 'tatami-room'))
  const tatami = boxOf(tables.filter((r) => r.area === 'tatami-room'))
  const all = boxOf(tables) ?? { x0: 0, y0: 0, x1: 40, y1: 40 }
  const top = all.y0 - pad - labelBand
  const bottom = all.y1 + pad
  const counterLeft = all.x1 + pad + 3
  const view = { x: all.x0 - pad - 1, y: top - 1, width: counterLeft + counterWidth + 1 - (all.x0 - pad - 1), height: bottom - top + 2 }

  // The counter: the hinoki bar runs down the zone with its eight stools drawn up against it, and
  // on the chef's side the sitting's time and how full it is, tied to the head of the bar.
  const seatTop = top + 11
  const seatStep = Math.max(0.5, (bottom - 4.6 - seatTop) / (counterSeats - 1))
  // The bar stands towards the zone's left, so the sittings named on the chef's side have room for their words.
  const barX = counterLeft + 7.4
  const barWidth = 3.4
  const stoolX = barX - 2.1
  const noteX = barX + barWidth + 2.2

  return (
    <div className="space-y-3">
      {/*
        On a phone the plan keeps a readable size and scrolls sideways rather than shrinking its
        labels. While part of it is out of view its right edge fades and a line beneath says what
        is there, so the tatami rooms are not missed.
      */}
      <div ref={frame} onScroll={measure} className={`overflow-x-auto ${scroll.more ? '[mask-image:linear-gradient(to_right,black_calc(100%-3rem),transparent)]' : ''}`}>
        <svg
          role="img"
          aria-label="Floor plan of the dining room, the counter and the tatami rooms"
          viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
          className="tabular w-full min-w-[40rem] rounded-sm border border-rule bg-raised"
        >
          {dining && (
            <g>
              <rect x={dining.x0 - pad} y={top} width={dining.x1 - dining.x0 + pad * 2} height={bottom - top} rx={0.6} fill="var(--surface)" fillOpacity={0.55} stroke="var(--rule)" strokeWidth={0.25} />
              <text x={dining.x0 - pad + 1.6} y={top + 2.7} {...zoneLabel}>
                DINING ROOM
              </text>
            </g>
          )}
          {tatami && (
            <g>
              <rect x={tatami.x0 - pad} y={top} width={tatami.x1 - tatami.x0 + pad * 2} height={bottom - top} rx={0.6} fill="var(--surface)" fillOpacity={0.55} stroke="var(--rule)" strokeWidth={0.25} />
              <text x={tatami.x0 - pad + 1.6} y={top + 2.7} {...zoneLabel}>
                PRIVATE TATAMI
              </text>
            </g>
          )}
          <g>
            <title>{sittings.length > 0 ? `Counter: ${sittings.map((s) => `${s.time}, ${s.taken} of ${counterSeats} seats`).join('; ')}` : `Counter: ${counterSeats} seats, nothing booked`}</title>
            <rect x={counterLeft} y={top} width={counterWidth} height={bottom - top} rx={0.6} fill="var(--surface)" fillOpacity={0.55} stroke="var(--rule)" strokeWidth={0.25} />
            <text x={counterLeft + 1.6} y={top + 2.7} {...zoneLabel}>
              OMAKASE COUNTER
            </text>
            <text x={counterLeft + 1.6} y={top + 5.1} {...zoneLabel}>
              {`${counterSeats} SEATS`}
            </text>
            {/* The hinoki bar, with the grain running its length. */}
            <rect x={barX} y={seatTop - 2.8} width={barWidth} height={seatStep * (counterSeats - 1) + 5.6} rx={0.5} fill="var(--raised)" stroke="var(--ink)" strokeWidth={0.3} />
            <path d={`M${barX + 1.15} ${seatTop - 1.8}V${seatTop + seatStep * (counterSeats - 1) + 1.8}M${barX + 2.25} ${seatTop - 1.8}V${seatTop + seatStep * (counterSeats - 1) + 1.8}`} stroke="var(--rule)" strokeWidth={0.2} />
            {/* Eight stools, each drawn up to the bar; the first ones take the look of the parties booked on them, as the key has it. */}
            {Array.from({ length: counterSeats }, (_, seat) => {
              const look = looks[stools[seat] ?? 'free']
              return <circle key={seat} cx={stoolX} cy={seatTop + seat * seatStep} r={1.5} fill={look.fill} stroke={look.edge} strokeWidth={Math.max(0.3, look.stroke * 0.7)} strokeDasharray={look.dash} />
            })}
            {/* A short leader ties the sitting to the head of the bar. */}
            <path d={`M${barX + barWidth} ${seatTop}H${noteX - 0.7}`} stroke="var(--muted)" strokeWidth={0.2} />
            {onNow ? (
              <>
                {/* The time is named for what it is, a seating: the stools drawn are this one's, and the times beneath are the day's others. */}
                <text data-counter-sitting="shown" x={noteX} y={seatTop + 0.8} fontSize={2.3} fontWeight={600} fill="var(--ink)">
                  {onNow.time}
                  <tspan fontSize={1.9} fontWeight={500} fill="var(--muted)">
                    {' seating'}
                  </tspan>
                </text>
                <text x={noteX} y={seatTop + 2.9} dominantBaseline="middle" fontSize={1.9} fill="var(--muted)">
                  {`${Math.min(onNow.taken, counterSeats)}/${counterSeats} seats`}
                </text>
                {waitingAtCounter && (
                  <text x={noteX} y={seatTop + 5.6} dominantBaseline="middle" fontSize={1.8} fontWeight={600} fill={waitingAtCounter.tone === 'late' ? 'var(--error)' : 'var(--ink)'}>
                    {`${waitingAtCounter.seats} ${waitingAtCounter.tone}`}
                  </text>
                )}
              </>
            ) : (
              <text x={noteX} y={seatTop} dominantBaseline="middle" fontSize={1.8} fill="var(--muted)">
                No sittings
              </text>
            )}
            {others.map((sitting, index) => (
              <g key={sitting.time}>
                <text data-counter-sitting="other" x={noteX} y={seatTop + 9.65 + index * 6.2} fontSize={1.9} fontWeight={500} fill="var(--ink)">
                  {sitting.time}
                  <tspan fontSize={1.9} fontWeight={400} fill="var(--muted)">
                    {' seating'}
                  </tspan>
                </text>
                <text x={noteX} y={seatTop + 11.6 + index * 6.2} dominantBaseline="middle" fontSize={1.9} fill="var(--muted)">
                  {`${Math.min(sitting.taken, counterSeats)}/${counterSeats} seats`}
                </text>
              </g>
            ))}
          </g>
          {tables.map((r) => {
            const state = states.get(r.code)!
            const look = looks[state.tone]
            const room = r.area === 'tatami-room'
            const centre = r.x + r.width / 2
            const middle = r.y + r.height / 2
            // The drawn table: a dining table a little deeper than its footprint (a two-top a little wider too), a room as it is.
            const y = room ? r.y : r.y - tableGrow
            const height = room ? r.height : r.height + tableGrow * 2
            const widen = !room && r.width < smallTable ? smallTableGrow : 0
            const x = r.x - widen
            const width = r.width + widen * 2
            const nameSize = room ? 2.0 : 1.85
            const name = state.party ? nameOn(state.party, width - 1.5, nameSize) : { text: `${r.seats} seats`, size: nameSize }
            // Up to three lines inside: the table, what is happening, and who.
            const lines = [
              { text: r.code, size: room ? 2.6 : 2.2, weight: 600, fill: look.text },
              ...(state.detail ? [{ text: state.detail, size: room ? 2 : 1.85, weight: state.tone === 'next' ? 600 : 500, fill: state.tone === 'late' ? 'var(--error)' : look.text }] : []),
              { text: name.text, size: name.size, weight: 400, fill: look.text },
            ]
            const pitch = room ? 3 : lines.length > 2 ? 2.45 : 2.7
            // In a room the words sit on its low table: a plate of the room's own ground, so no mat line runs behind them.
            const plate = { width: Math.max(12, ...lines.map((line) => widthOf(line.text, line.size) + 3.2)), height: lines.length * pitch + 1.8 }
            // Chairs fill solid ink only when seated; an arrived party's reserved chairs take the amber arrived treatment so Seated is never ambiguous.
            const occupiedSeats = state.tone === 'seated' || state.tone === 'arrived' ? Math.min(state.party?.partySize ?? 0, r.seats) : 0
            const perSide = Math.ceil(r.seats / 2)
            const chairs = room
              ? []
              : Array.from({ length: r.seats }, (_, seat) => {
                  const side = seat % 2
                  const along = Math.floor(seat / 2)
                  return { x: r.x + ((along + 0.5) * r.width) / perSide - 1.1, y: side === 0 ? y - 1.7 : y + height + 0.6, occupied: seat < occupiedSeats }
                })
            return (
              <g key={r.id}>
                <title>{`${r.code}: ${state.label}`}</title>
                {chairs.map((chair, seat) => {
                  const fill = !chair.occupied ? 'var(--raised)' : state.tone === 'arrived' ? 'var(--warning-soft)' : 'var(--ink)'
                  const stroke = !chair.occupied ? 'var(--muted)' : state.tone === 'arrived' ? 'var(--warning)' : 'var(--ink)'
                  const strokeWidth = chair.occupied && state.tone === 'arrived' ? 0.35 : 0.2
                  return <rect key={seat} x={chair.x} y={chair.y} width={2.2} height={1.1} rx={0.45} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
                })}
                {/* A tatami room sits behind shoji: a second frame around it. */}
                {room && <rect x={r.x - 0.9} y={r.y - 0.9} width={r.width + 1.8} height={r.height + 1.8} rx={0.3} fill="none" stroke="var(--muted)" strokeWidth={0.2} />}
                <rect x={x} y={y} width={width} height={height} rx={room ? 0.4 : 1} fill={look.fill} stroke={look.edge} strokeWidth={look.stroke} strokeDasharray={look.dash} />
                {/* The mats, laid as in a real room: three across the top, two below. */}
                {room && (
                  <path
                    d={`M${r.x} ${middle}H${r.x + r.width}M${r.x + r.width / 3} ${r.y}V${middle}M${r.x + (r.width * 2) / 3} ${r.y}V${middle}M${centre} ${middle}V${r.y + r.height}`}
                    stroke={look.text}
                    strokeWidth={0.18}
                    opacity={0.3}
                  />
                )}
                {room && <rect x={centre - plate.width / 2} y={middle - plate.height / 2} width={plate.width} height={plate.height} rx={0.5} fill={look.fill} stroke={look.text} strokeOpacity={0.3} strokeWidth={0.18} />}
                {lines.map((line, index) => (
                  <text
                    key={index}
                    x={centre}
                    // Three lines sit closer than two, so all of them stay inside the table with air to its edge.
                    y={middle + 0.15 + (index - (lines.length - 1) / 2) * pitch}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={line.size}
                    fontWeight={line.weight}
                    fill={line.fill}
                  >
                    {line.text}
                  </text>
                ))}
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
            {/*
              Each swatch is the table's own fill and edge, as a box rather than a drawing: a box's
              border is set on whole pixels wherever the key lands, so every outline is drawn in its
              full colour (Free's in `muted`, 7:1 on the card, as a free table's is) and never
              smeared over two pixels at half strength.
            */}
            <span aria-hidden="true" data-key={tone} className={`size-3 shrink-0 rounded-sm ${looks[tone].swatch}`} />
            {looks[tone].label}
          </li>
        ))}
      </ul>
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
