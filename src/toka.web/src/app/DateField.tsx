import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Calendar } from './Calendar'
import { formatDate } from './dates'
import { localeFor } from './format'

type DateFieldProps = {
  id: string
  describedBy?: string
  value: string
  onChange: (date: string) => void
  min: string
  max: string
  isAvailable?: (date: string) => boolean
  start?: string
  /** The control's look: the guest or staff input classes. */
  className: string
  compact?: boolean
  /** Which edge of the button the calendar lines up with; 'end' for a field at the right of a header. */
  align?: 'start' | 'end'
  invalid?: boolean
  /** Shown, but not opened, while what it needs (such as the restaurant's today) is loading. */
  disabled?: boolean
  /** The restaurant's today (yyyy-mm-dd), marked in the calendar; by default the browser's. */
  today?: string
}

/**
 * A date as a button that opens a Calendar beneath it. The button carries the field's label and
 * shows the date written out in the site's language, never the browser's own mm/dd/yyyy.
 */
export function DateField({ id, describedBy, value, onChange, min, max, isAvailable, start, className, compact = false, align = 'start', invalid, disabled = false, today }: DateFieldProps) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  const close = () => {
    setOpen(false)
    button.current?.focus()
  }

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault()
          close()
        }
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !root.current?.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={button}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        // The label's id comes from GuestField or Field; naming by label and value lets a screen
        // reader hear the chosen date, which a <label> alone would replace.
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        className={`${className} flex items-center justify-between gap-2 text-left disabled:cursor-wait ${value ? '' : 'text-muted'}`}
      >
        <span id={`${id}-value`} className="truncate">{value ? formatDate(value, localeFor(i18n.language), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : t('calendar.choose')}</span>
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.25">
          <rect x="2.5" y="3.5" width="11" height="10" rx="1" />
          <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div role="dialog" aria-label={t('calendar.choose')} className={`popover-in absolute top-full z-20 mt-1 rounded-md border border-transparent bg-paper p-3 shadow-[var(--overlay-shadow)] ${align === 'end' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'}`}>
          <Calendar
            value={value}
            min={min}
            max={max}
            isAvailable={isAvailable}
            start={start}
            compact={compact}
            today={today}
            autoFocus
            onChange={(date) => {
              onChange(date)
              close()
            }}
          />
        </div>
      )}
    </div>
  )
}
