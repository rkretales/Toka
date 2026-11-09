import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { addDays, addMonths, clamp, formatDate, monthOf, weekdayOf, weeksOf } from './dates'
import { localeFor } from './format'

type CalendarProps = {
  /** The chosen date (yyyy-mm-dd), or '' for none yet. */
  value: string
  onChange: (date: string) => void
  /** The first and last dates that can be shown. */
  min: string
  max: string
  /** Whether a date in range can be chosen; a day that cannot is shown struck through. */
  isAvailable?: (date: string) => boolean
  /** The date to open on while nothing is chosen; by default the first day that can be chosen. */
  start?: string
  /** Moves focus into the grid when it first renders, as a popover does when it opens. */
  autoFocus?: boolean
  /** The staff app's denser size: smaller cells, the UI face for the month. */
  compact?: boolean
  /** Today (yyyy-mm-dd), marked with a dot; by default the browser's own date. */
  today?: string
}

/** The browser's date (yyyy-mm-dd), for a caller that does not know the restaurant's. */
const localToday = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/**
 * A month grid after the WAI-ARIA date picker pattern: one tab stop, arrow keys move by day and
 * week, Home and End to the ends of the week, Page Up and Page Down by month. Days that cannot be
 * chosen stay focusable, so a keyboard or screen reader user hears that they exist and are closed;
 * the month buttons at the ends of the window likewise stay focusable rather than drop focus.
 */
export function Calendar({ value, onChange, min, max, isAvailable = () => true, start, autoFocus = false, compact = false, today = localToday() }: CalendarProps) {
  const { t, i18n } = useTranslation()
  const locale = localeFor(i18n.language)
  const firstChoosable = () => {
    for (let day = min; day <= max; day = addDays(day, 1)) if (isAvailable(day)) return day
    return min
  }
  const [active, setActive] = useState(() => (value && value >= min && value <= max ? value : start ? clamp(start, min, max) : firstChoosable()))
  const [month, setMonth] = useState(() => monthOf(active))
  const focusActive = useRef(autoFocus)
  const grid = useRef<HTMLTableElement>(null)
  const titleId = useId()

  useEffect(() => {
    if (!focusActive.current) return
    focusActive.current = false
    grid.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus()
  }, [active])

  const choosable = (date: string) => date >= min && date <= max && isAvailable(date)

  const moveTo = (date: string) => {
    const next = clamp(date, min, max)
    // At the edge of the window nothing moves; a flag left set would pull focus in later.
    focusActive.current = next !== active
    setActive(next)
    setMonth(monthOf(next))
  }

  const turnMonth = (months: number) => {
    const next = monthOf(addMonths(month, months))
    setMonth(next)
    setActive(clamp(addMonths(active, months), next < min ? min : next, max))
  }

  const onKeyDown = (event: KeyboardEvent, date: string) => {
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(date, -1),
      ArrowRight: () => addDays(date, 1),
      ArrowUp: () => addDays(date, -7),
      ArrowDown: () => addDays(date, 7),
      Home: () => addDays(date, -weekdayOf(date)),
      End: () => addDays(date, 6 - weekdayOf(date)),
      PageUp: () => addMonths(date, -1),
      PageDown: () => addMonths(date, 1),
    }
    if (moves[event.key]) {
      event.preventDefault()
      moveTo(moves[event.key]())
    }
  }

  const weekdays = weeksOf('2026-11-01')[1].map((day) => ({ short: formatDate(day!, locale, { weekday: 'narrow' }), long: formatDate(day!, locale, { weekday: 'long' }) }))
  const activeInView = monthOf(active) === month
  const cell = compact ? 'size-8' : 'size-10'

  return (
    <div className="w-fit">
      <div className="flex items-center justify-between gap-2">
        <p id={titleId} aria-live="polite" className={compact ? 'font-semibold' : 'font-serif text-g-lg'}>
          {formatDate(month, locale, { month: 'long', year: 'numeric' })}
        </p>
        <div className="flex">
          <button
            type="button"
            onClick={() => month <= monthOf(min) || turnMonth(-1)}
            aria-disabled={month <= monthOf(min) || undefined}
            aria-label={t('calendar.previousMonth')}
            className={`grid ${cell} place-items-center rounded-sm hover:bg-surface aria-disabled:cursor-not-allowed aria-disabled:opacity-40`}
          >
            <Chevron direction="left" />
          </button>
          <button
            type="button"
            onClick={() => month >= monthOf(max) || turnMonth(1)}
            aria-disabled={month >= monthOf(max) || undefined}
            aria-label={t('calendar.nextMonth')}
            className={`grid ${cell} place-items-center rounded-sm hover:bg-surface aria-disabled:cursor-not-allowed aria-disabled:opacity-40`}
          >
            <Chevron direction="right" />
          </button>
        </div>
      </div>
      <table ref={grid} role="grid" aria-labelledby={titleId} className="tabular mt-2 border-collapse text-center">
        <thead>
          <tr>
            {weekdays.map((day) => (
              <th key={day.long} scope="col" abbr={day.long} className={`${cell} font-normal text-muted ${compact ? 'text-s-xs' : 'text-g-sm'}`}>
                {day.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeksOf(month).map((week, row) => (
            <tr key={row}>
              {week.map((date, column) =>
                date === null ? (
                  <td key={column} />
                ) : (
                  <td key={date} role="gridcell" aria-selected={date === value} className="p-0">
                    <button
                      type="button"
                      tabIndex={date === (activeInView ? active : month) ? 0 : -1}
                      aria-label={formatDate(date, locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                      aria-disabled={choosable(date) ? undefined : true}
                      aria-current={date === today ? 'date' : undefined}
                      onClick={() => {
                        setActive(date)
                        if (choosable(date)) onChange(date)
                      }}
                      onKeyDown={(event) => onKeyDown(event, date)}
                      className={`${cell} relative rounded-sm ${
                        date === today ? "after:absolute after:bottom-1 after:left-1/2 after:size-1 after:-translate-x-1/2 after:rounded-full after:bg-shu after:content-['']" : ''
                      } ${
                        date === value
                          ? 'bg-ink text-paper'
                          : choosable(date)
                            ? 'hover:bg-surface'
                            : date < min || date > max
                              ? 'cursor-default text-muted opacity-50'
                              : 'cursor-not-allowed text-muted line-through'
                      }`}
                    >
                      {Number(date.slice(8))}
                    </button>
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The calendar's shape while its open days load, so the page does not jump when they arrive. */
export function CalendarSkeleton({ label, compact = false }: { label: string; compact?: boolean }) {
  const cell = compact ? 'size-8' : 'size-10'
  return (
    <div role="status" aria-busy="true" className="w-fit">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        <div className={`flex items-center justify-between ${compact ? 'h-8' : 'h-10'}`}>
          <span className="h-4 w-32 rounded-sm bg-surface" />
        </div>
        <div className="mt-2 grid grid-cols-7">
          {Array.from({ length: 35 }, (_, i) => (
            <span key={i} className={`${cell} grid place-items-center`}>
              <span className="size-5 rounded-sm bg-surface" />
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

function Chevron({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d={direction === 'left' ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
