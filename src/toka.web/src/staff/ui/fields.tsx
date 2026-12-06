import { CircleAlert } from 'lucide-react'
import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { DateField } from '../../app/DateField'
import { addDays } from '../../app/dates'
import { todayIn } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { friendly } from './problems'

const control = 'mt-1 h-8 w-full rounded-sm border border-rule bg-paper px-2 aria-invalid:border-error'

type FieldProps = { label: string; errors?: string[]; hint?: string }

/**
 * A form's summary line, with its icon. When it appears, focus moves to the first field marked
 * invalid in the same form, so the user lands on what needs fixing rather than on the button; when
 * no field is to blame (the server refused, or failed), focus moves to the line itself, never to
 * the page behind.
 */
export function FormAlert({ children }: { children: ReactNode }) {
  const alert = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const form = alert.current?.closest('form')
    // The form already put focus on the field to fix (not on its button): leave it there.
    const active = document.activeElement
    if (form && active && form.contains(active) && active.tagName !== 'BUTTON') return
    const invalid = form?.querySelector<HTMLElement>('input[aria-invalid="true"], select[aria-invalid="true"], textarea[aria-invalid="true"], button[aria-invalid="true"]')
    ;(invalid ?? alert.current)?.focus()
  }, [children])
  return (
    <p ref={alert} role="alert" tabIndex={-1} className="flex items-start gap-1.5 text-error focus:outline-hidden">
      <CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

function Field({ label, errors, hint, children }: FieldProps & { children: (ids: { id: string; describedBy?: string }) => ReactNode }) {
  const id = useId()
  const messageId = `${id}-message`
  const problem = errors?.[0] === undefined ? undefined : friendly(errors[0], label)
  const message = problem ?? hint
  return (
    <div>
      <label id={`${id}-label`} htmlFor={id} className="block font-medium">
        {label}
      </label>
      {children({ id, describedBy: message ? messageId : undefined })}
      {problem ? (
        <p id={messageId} className="mt-1 flex items-start gap-1 text-s-xs text-error">
          <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="mt-px shrink-0" />
          {problem}
        </p>
      ) : (
        message && (
          <p id={messageId} className="mt-1 text-s-xs text-muted">
            {message}
          </p>
        )
      )}
    </div>
  )
}

export function TextField({ label, errors, hint, ...input }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} errors={errors} hint={hint}>
      {({ id, describedBy }) => (
        <input id={id} aria-describedby={describedBy} aria-invalid={errors?.length ? true : undefined} className={control} {...input} />
      )}
    </Field>
  )
}

export function SelectField({ label, errors, hint, children, ...select }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} errors={errors} hint={hint}>
      {({ id, describedBy }) => (
        <select id={id} aria-describedby={describedBy} aria-invalid={errors?.length ? true : undefined} className={control} {...select}>
          {children}
        </select>
      )}
    </Field>
  )
}

type DateInputProps = FieldProps & {
  value: string
  onChange: (date: string) => void
  /** Defaults reach back to 2020 and two years ahead of the restaurant's today. */
  min?: string
  max?: string
  align?: 'start' | 'end'
}

/**
 * A staff date: the shared Calendar in its compact size, opening on the restaurant's today. Until
 * the restaurant (and so today) has loaded, it shows but does not open; an empty bound means none.
 */
export function DateInput({ label, errors, hint, value, onChange, min = '2020-01-01', max, align }: DateInputProps) {
  const restaurant = useRestaurant()
  const today = restaurant.data ? todayIn(restaurant.data.timeZone) : undefined
  return (
    <Field label={label} errors={errors} hint={hint}>
      {({ id, describedBy }) => (
        <DateField
          id={id}
          describedBy={describedBy}
          invalid={Boolean(errors?.length)}
          className={control}
          compact
          align={align}
          value={value}
          onChange={onChange}
          min={min || '2020-01-01'}
          max={max || (today ? addDays(today, 730) : '2099-12-31')}
          start={today}
          today={today}
          disabled={!today}
        />
      )}
    </Field>
  )
}
