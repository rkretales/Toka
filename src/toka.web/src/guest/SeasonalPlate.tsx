import type { ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import { microSeasonCount, type MicroSeason, type MonthDay } from './microSeasons'

/** The quarter of the old calendar a Micro-season falls in: kō 1–18 spring, 19–36 summer, 37–54 autumn, 55–72 winter. */
type Quarter = 'spring' | 'summer' | 'autumn' | 'winter'
const quarters: Quarter[] = ['spring', 'summer', 'autumn', 'winter']
const perQuarter = 18
const quarterOf = (ordinal: number) => quarters[Math.floor((ordinal - 1) / perQuarter)]

/** A pointed leaf blade from the origin, growing upwards: the stroke every motif is built from. */
const blade = (length: number, width: number) => `M0 0Q${width} ${-length * 0.45} 0 ${-length}Q${-width} ${-length * 0.45} 0 0Z`

type Sprig = { x: number; y: number; turn: number; size: number; accent?: boolean }

/** Where the branch carries its leaves, tip first; the last two have fallen. */
const sprigs: Sprig[] = [
  { x: 292, y: 60, turn: 40, size: 1.5 },
  { x: 176, y: 84, turn: 18, size: 1.45, accent: true },
  { x: 276, y: 172, turn: 122, size: 1.35 },
  { x: 60, y: 132, turn: -14, size: 1.4 },
  { x: 150, y: 150, turn: -62, size: 1.15 },
  { x: 232, y: 112, turn: 72, size: 1.2, accent: true },
  { x: 118, y: 163, turn: -104, size: 1.05 },
  { x: 205, y: 96, turn: -24, size: 0.95 },
  { x: 250, y: 226, turn: 158, size: 0.9, accent: true },
  { x: 108, y: 236, turn: 204, size: 0.7 },
]

const mapleLobes = [
  { turn: 0, length: 16 },
  { turn: 40, length: 14 },
  { turn: -40, length: 14 },
  { turn: 80, length: 10.5 },
  { turn: -80, length: 10.5 },
  { turn: 125, length: 6 },
  { turn: -125, length: 6 },
]

/** Autumn: a seven-lobed maple leaf (momiji), in outline or turned vermilion. */
function Maple({ accent }: { accent?: boolean }) {
  return (
    <>
      <path d="M0 0V7" stroke="var(--ink)" strokeWidth={0.6} strokeLinecap="round" />
      {mapleLobes.map((lobe) => (
        <g key={lobe.turn} transform={`rotate(${lobe.turn})`}>
          <path d={blade(lobe.length, lobe.length * 0.22)} fill={accent ? 'var(--shu)' : 'var(--paper)'} stroke={accent ? 'var(--shu)' : 'var(--ink)'} strokeWidth={0.6} strokeLinejoin="round" />
          <path d={`M0 0V${-lobe.length * 0.78}`} stroke={accent ? 'var(--shu-fg)' : 'var(--ink)'} strokeWidth={0.3} strokeLinecap="round" opacity={accent ? 0.7 : 0.6} />
        </g>
      ))}
    </>
  )
}

/** Spring: a five-petalled plum blossom, or a vermilion bud about to open. */
function Blossom({ accent }: { accent?: boolean }) {
  if (accent) {
    return (
      <>
        <circle cx={0} cy={-5} r={3.4} fill="var(--shu)" />
        <circle cx={5.5} cy={1} r={2.2} fill="var(--shu)" />
      </>
    )
  }
  return (
    <>
      {[0, 72, 144, 216, 288].map((turn) => (
        <circle key={turn} cx={0} cy={-5.2} r={4.3} transform={`rotate(${turn})`} fill="var(--paper)" stroke="var(--ink)" strokeWidth={0.6} />
      ))}
      {[36, 108, 180, 252, 324].map((turn) => (
        <path key={turn} d="M0 0V-3.6" transform={`rotate(${turn})`} stroke="var(--ink)" strokeWidth={0.35} strokeLinecap="round" />
      ))}
      <circle r={1.3} fill="var(--shu)" />
    </>
  )
}

/** Summer: a hanging cluster of bamboo leaves; one catches the light in vermilion. */
function Bamboo({ accent }: { accent?: boolean }) {
  return (
    <>
      {[-34, -10, 14, 40].map((turn, index) => {
        const lit = accent && index === 1
        return <path key={turn} d={blade(24 - Math.abs(turn) * 0.12, 2.9)} transform={`rotate(${turn})`} fill={lit ? 'var(--shu)' : 'var(--paper)'} stroke={lit ? 'var(--shu)' : 'var(--ink)'} strokeWidth={0.6} strokeLinejoin="round" />
      })}
    </>
  )
}

/** Winter: a fan of pine needles, or a cluster of vermilion berries under it. */
function Pine({ accent }: { accent?: boolean }) {
  return (
    <>
      {[-72, -54, -36, -18, 0, 18, 36, 54, 72].map((turn) => (
        <path key={turn} d="M0 0V-15" transform={`rotate(${turn})`} stroke="var(--ink)" strokeWidth={0.6} strokeLinecap="round" />
      ))}
      {accent && (
        <>
          <circle cx={-3} cy={5} r={2.3} fill="var(--shu)" />
          <circle cx={3} cy={6} r={2.3} fill="var(--shu)" />
          <circle cx={0} cy={10} r={2.3} fill="var(--shu)" />
        </>
      )}
    </>
  )
}

const motifs: Record<Quarter, (props: { accent?: boolean }) => ReactElement> = { spring: Blossom, summer: Bamboo, autumn: Maple, winter: Pine }

const seasonMarks = ['春', '夏', '秋', '冬']

function formatDay({ month, day }: MonthDay, language: string) {
  if (language === 'ja') return `${month}月${day}日`
  return `${day} ${new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(2001, month - 1, 1))}`
}

/**
 * The seasonal plate: a menu-card frame holding a branch drawn for the season's quarter, and the
 * year's 72 Micro-seasons as a strip of ticks with today's marked. Drawn in the page's own ink,
 * paper and shu, so it follows the theme; the drawing is decoration, the caption carries the facts.
 */
export function SeasonalPlate({ season }: { season: MicroSeason }) {
  const { t, i18n } = useTranslation()
  const japanese = i18n.language === 'ja'
  const Motif = motifs[quarterOf(season.ordinal)]
  const current = season.ordinal - 1

  return (
    // The mat and the inner frame: two hairlines, as a printed menu card sits in its folder.
    <figure className="border border-rule bg-surface/60 p-2 sm:p-2.5">
      <div className="border border-rule bg-paper">
        <div className="flex items-baseline justify-between gap-4 px-4 pt-4 sm:px-5">
          <p className="flex items-baseline gap-2.5">
            <span lang="ja" className="font-serif text-g-lg leading-none">
              {season.solarTerm.name}
            </span>
            {!japanese && <span className="text-g-sm text-muted">{season.solarTerm.english}</span>}
          </p>
          {/* A small label, so the Gothic in full ink (15.8:1): a Mincho hairline at 14px washes out, whatever colour it is set in. */}
          <p lang="ja" aria-hidden="true" className="font-sans text-g-sm text-ink">
            七十二候
          </p>
        </div>

        <svg aria-hidden="true" viewBox="0 0 320 250" className="block w-full">
          {/* Paper grain: a few fibres caught in the sheet. */}
          <g stroke="var(--rule)" strokeWidth={0.5} strokeLinecap="round" opacity={0.7}>
            <path d="M18 38H96M148 22H214M236 204H304M30 188H82M190 240H262M8 118H40" />
          </g>
          {/* The moon behind the branch: a step off the paper, never a colour. */}
          <circle cx={226} cy={92} r={56} fill="var(--surface)" stroke="var(--rule)" strokeWidth={0.75} />
          <g fill="none" stroke="var(--ink)" strokeLinecap="round">
            <path d="M-6 238C60 214 96 168 150 150S236 110 292 60" strokeWidth={2.2} />
            <path d="M118 163C128 128 150 104 176 84" strokeWidth={1.3} />
            <path d="M196 131C226 140 250 150 276 172" strokeWidth={1.3} />
            <path d="M84 198C70 176 62 158 60 132" strokeWidth={1.1} />
            <path d="M232 112C226 106 214 100 205 96" strokeWidth={0.9} />
          </g>
          {sprigs.map((sprig) => (
            <g key={`${sprig.x}-${sprig.y}`} transform={`translate(${sprig.x} ${sprig.y}) rotate(${sprig.turn}) scale(${sprig.size})`}>
              <Motif accent={sprig.accent} />
            </g>
          ))}
        </svg>

        <div className="border-t border-rule px-4 pt-3 pb-4 sm:px-5">
          {/*
            The year as 72 ticks, a taller one where each solar term begins; today's stands in shu.
            The kō gone by are in full ink, those to come in ink at 65% (5.1:1 on paper, 6.7:1 on
            sumi): each still a tick that can be counted, and plainly behind the ones before today.
            The first kō of each season (1, 19, 37, 55) is a boundary post: taller again, at full
            strength whether it is past or to come, and run through the foot of the strip to meet
            the rule beside its season's mark below.

            The ticks are rules, not strokes in a drawing: 72 lines at a pitch that is never a whole
            number of pixels would each be smeared over two, some sharp and some soft, and the strip
            would shimmer. A rule is set on whole pixels by the browser, so every tick is one pixel
            wide in its full colour (today's two), on the same 288 units the season marks below are
            placed by. Drawn as borders, so Windows High Contrast keeps them.
          */}
          <div role="img" aria-label={t('home.plate.calendar')} data-ko-strip className="relative h-6">
            {Array.from({ length: microSeasonCount }, (_, index) => {
              const at = `${((2 + index * 4) / 288) * 100}%`
              const isCurrent = index === current
              const opensSeason = index % perQuarter === 0
              if (isCurrent) return <span key={index} data-ko="today" style={{ left: `calc(${at} - 1px)` }} className={`absolute top-1.5 border-l-2 border-shu-ink ${opensSeason ? 'bottom-0' : 'bottom-0.5'}`} />
              if (opensSeason) return <span key={index} data-quarter-post style={{ left: `calc(${at} - 0.5px)` }} className="absolute top-2 bottom-0 border-l border-muted" />
              return <span key={index} data-ko={index < current ? 'past' : 'to-come'} style={{ left: `calc(${at} - 0.5px)` }} className={`absolute bottom-0.5 border-l ${index % 3 === 0 ? 'top-2.5' : 'top-3.5'} ${index < current ? 'border-ink' : 'border-ink/65'}`} />
            })}
            <span style={{ left: `calc(${((2 + current * 4) / 288) * 100}% - 2px)` }} className="absolute top-0 size-1 rounded-full border-2 border-shu-ink" />
          </div>
          {/*
            The four seasons under their quarters, set as type rather than drawn, so each keeps its
            size on a phone. The row starts on the strip's first tick (2 of its 288 units in, less
            half the rule's own pixel) and every quarter opens with a rule that carries its boundary
            post down past the mark: four posts, winter's included, each clear of its mark by 6px.
            Small marks, so the Gothic, never the Mincho, whose hairlines wash out at 14px, and all
            four in full ink (15.8:1 on paper, 14.6:1 on sumi): a thin stroke at this size renders
            well under the colour it is set in, so none is held back. The season being read is told
            by weight, semibold beside regular, and by today's shu tick standing in its quarter.
          */}
          <p lang="ja" aria-hidden="true" style={{ width: '100%', marginLeft: 'calc(100% * 2 / 288 - 0.5px)' }} className="grid grid-cols-4 font-sans text-g-sm leading-none text-ink">
            {seasonMarks.map((mark, index) => (
              <span key={mark} data-quarter={quarters[index]} className={`border-l border-muted pt-1.5 pb-0.5 pl-1.5 ${quarters[index] === quarterOf(season.ordinal) ? 'font-semibold' : ''}`}>
                {mark}
              </span>
            ))}
          </p>
          <figcaption className="tabular mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-g-sm">
            <span className="font-medium">{t('home.plate.position', { n: season.ordinal, total: microSeasonCount })}</span>
            <span className="text-muted">{t('home.plate.next', { date: formatDay(season.next, i18n.language) })}</span>
          </figcaption>
        </div>
      </div>
    </figure>
  )
}
