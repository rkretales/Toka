import { useTranslation } from 'react-i18next'

/** How deep the houses stand around a block's courtyard, in the plan's units. */
const depth = 9

/**
 * A city block as a surveyor draws it, in hairlines and no fill: its outline, the courtyard inside,
 * and the party walls between the houses that ring it. The same hand as the seasonal plate.
 */
function Block({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const across = Math.max(1, Math.round((width - depth * 2) / 24))
  const down = Math.max(1, Math.round((height - depth * 2) / 24))
  const walls = [
    ...Array.from({ length: across - 1 }, (_, index) => {
      const at = x + depth + ((index + 1) * (width - depth * 2)) / across
      return `M${at} ${y}V${y + depth}M${at} ${y + height - depth}V${y + height}`
    }),
    ...Array.from({ length: down - 1 }, (_, index) => {
      const at = y + depth + ((index + 1) * (height - depth * 2)) / down
      return `M${x} ${at}H${x + depth}M${x + width - depth} ${at}H${x + width}`
    }),
  ].join('')
  return (
    <g fill="none" strokeLinejoin="round">
      <rect x={x} y={y} width={width} height={height} rx={1} stroke="var(--muted)" strokeWidth={0.85} opacity={0.95} />
      <rect x={x + depth} y={y + depth} width={width - depth * 2} height={height - depth * 2} stroke="var(--rule)" strokeWidth={0.6} />
      {/* The corners, mitred where two rows of houses meet, and the walls between neighbours. */}
      <path
        d={`M${x} ${y}l${depth} ${depth}M${x + width} ${y}l${-depth} ${depth}M${x} ${y + height}l${depth} ${-depth}M${x + width} ${y + height}l${-depth} ${-depth}${walls}`}
        stroke="var(--rule)"
        strokeWidth={0.5}
      />
    </g>
  )
}

/**
 * Where Tōka is: a locator drawn like an architect's site plan, not a street map. City blocks are
 * hairline contours with their courtyards, the streets are the paper between them, and the only
 * colour is the walk from the station to the lantern seal at the door. The address beside it says
 * the same in words.
 *
 * The plan is framed, not cropped: the five blocks of the quarter are each drawn whole, a margin of
 * paper (12 units or more) between them and the sheet's edge, and only what runs on in the city
 * (the railway, the quay and the harbour) runs off the sheet. The plan is fitted inside its frame
 * (`meet`), never sliced by it, so no block is ever cut by an edge at any width; where the frame is
 * taller or wider than the plan, the railway and the harbour carry on into the room left over.
 */
export function LanternMap({ className }: { className?: string }) {
  const { t, i18n } = useTranslation()
  const japanese = i18n.language === 'ja'
  // Latin labels are tracked out as on a printed plan; Japanese is never letter-spaced.
  const tracking = japanese ? undefined : '0.08em'

  // Captions are the page's ink held back a little: firmer than muted on sumi (about 10:1) and on paper (8:1).
  const caption = { fill: 'var(--ink)', fillOpacity: 0.82 }
  // A label set over the plan keeps a thin edge of paper around it, so no hairline runs through a letter.
  const halo = { stroke: 'var(--paper)', strokeWidth: 3, strokeLinejoin: 'round' as const, paintOrder: 'stroke' as const }

  return (
    // The plan is drawn close around the walk, so its labels stay a readable size on a phone.
    <svg role="img" aria-label={t('home.map.alt')} viewBox="48 2 298 290" preserveAspectRatio="xMidYMid meet" className={className}>
      <rect x={-400} y={-400} width={1200} height={1200} fill="var(--paper)" />

      {/* The harbour, east of the quay: both run on past the sheet, above, below and to the east. */}
      <path d="M298 -400H800V800H298Z" fill="var(--surface)" />
      <path d="M298 -400V800" stroke="var(--ink)" strokeWidth={1} />
      <g fill="none" stroke="var(--muted)" strokeWidth={0.7} strokeLinecap="round" opacity={0.7}>
        <path d="M306 84q5-4 10 0t10 0t10 0M312 108q5-4 10 0t10 0M306 244q5-4 10 0t10 0t10 0M312 270q5-4 10 0t10 0" />
      </g>
      <text x={326} y={170} textAnchor="middle" transform="rotate(-90 326 170)" fontSize={11.5} letterSpacing={tracking} className="font-serif italic" {...caption}>
        {t('home.map.harbour')}
      </text>

      {/*
        City blocks, each a ring of houses around its courtyard; the lanes are the paper left between
        them. Lantern Lane (y 152 to 196) is drawn 44 units wide, wider than its side streets: it holds
        the walk and a line of lettering on either side of it, each clear of the walk and of the blocks.
        Two blocks north of the lane and three south of it, every one whole and inside the sheet: the
        nearest stands 34 units in from the west edge (the walk comes down that margin), 12 from the
        quay and 14 above the foot.
      */}
      <Block x={82} y={54} width={96} height={98} />
      <Block x={190} y={54} width={96} height={98} />
      <Block x={82} y={196} width={52} height={82} />
      <Block x={146} y={196} width={40} height={82} />
      <Block x={198} y={196} width={88} height={82} />

      {/* The railway and the station: the line runs on west past the sheet, and ends at the quay. */}
      <path d="M-406 34H298" stroke="var(--ink)" strokeWidth={3.2} />
      <path d="M-406 34H298" stroke="var(--paper)" strokeWidth={1.6} strokeDasharray="7 7" />
      <circle cx={70} cy={34} r={6.5} fill="var(--paper)" stroke="var(--ink)" strokeWidth={1.2} />
      <circle cx={70} cy={34} r={2.4} fill="var(--ink)" />
      <text x={82} y={21} fontSize={12} fontWeight={500} fill="var(--ink)">
        {t('home.map.station')}
      </text>

      {/* The walk: down from the station, along the lane, and in at the door above the lantern seal. */}
      <path d="M70 45V174H215V196" fill="none" stroke="var(--shu-ink)" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="0.1 5.6" />
      {/*
        The lane's name above the walk, the time it takes beneath it: both in the lane, neither in a
        courtyard. Each line keeps 4 units or more of paper to the dotted walk and to the nearest block,
        and the time ends 12 units short of where the walk turns in at the door. Japanese sits half a
        unit or a unit lower: its glyphs fill the em, so they rise higher than Latin capitals.
      */}
      <text x={88} y={japanese ? 166 : 165.25} fontSize={11.5} letterSpacing={tracking} {...caption} {...halo}>
        {t('home.map.lane')}
      </text>
      <text x={203} y={japanese ? 189.5 : 188.5} textAnchor="end" fontSize={11.5} fontWeight={500} {...caption} {...halo}>
        {t('home.map.walk')}
      </text>

      {/* Tōka: the one building drawn in ink, on the lane side of its block, with the lantern seal at its door. */}
      <rect x={198} y={196} width={88} height={48} rx={1.5} fill="var(--paper)" stroke="var(--ink)" strokeWidth={1} />
      <rect x={204} y={202} width={22} height={22} fill="var(--shu)" />
      <text x={215} y={218} textAnchor="middle" fontSize={14} fill="var(--shu-fg)" lang="ja" className="font-serif">
        灯
      </text>
      <text x={232} y={218} fontSize={13.5} fill="var(--ink)" className="font-serif">
        {japanese ? '灯花' : 'Tōka'}
      </text>
      {/* 11.25, the largest that keeps "Lantern Lane 1" inside the building with room to spare. */}
      <text x={204} y={japanese ? 238 : 237.5} fontSize={11.25} {...caption}>
        {t('home.map.address')}
      </text>

      {/* North. */}
      <g stroke="var(--muted)" strokeWidth={0.8} strokeLinecap="round" fill="none">
        <path d="M326 30V14M322.5 18.5L326 14L329.5 18.5" />
      </g>
      <text x={326} y={44.5} textAnchor="middle" fontSize={11.5} {...caption}>
        N
      </text>
    </svg>
  )
}
