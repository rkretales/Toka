import type { TFunction } from 'i18next'
import { ApiProblem } from '../app/api'
import i18n from '../app/i18n'

/** Field name (as the API names it, e.g. `guest.email`) to a message in the guest's language. */
export type FieldErrors = Record<string, string>

const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The contact details every guest form asks for; the phone only where the restaurant needs it. */
export function checkContact(guest: { name: string; email: string; phone: string }, t: TFunction, { phone }: { phone: boolean }): FieldErrors {
  const errors: FieldErrors = {}
  if (guest.name.trim() === '') errors['guest.name'] = t('form.name')
  if (guest.email.trim() === '') errors['guest.email'] = t('form.email')
  else if (!emailShape.test(guest.email.trim())) errors['guest.email'] = t('form.emailFormat')
  if (phone && guest.phone.trim() === '') errors['guest.phone'] = t('form.phone')
  return errors
}

/**
 * What to tell the guest when the server says no, in their language: a known code has its own
 * words, a server fault never shows its English title, and anything else falls back to the
 * server's title only on the English site.
 */
export function problemMessage(error: unknown, t: TFunction): string | null {
  if (!error) return null
  if (!(error instanceof ApiProblem)) return t('form.failed')
  if (i18n.exists(`problem.${error.code}`)) return t(`problem.${error.code}`)
  if (error.code === 'validation.failed') return t('form.check')
  if (error.status >= 500 || error.code === 'request.unreadable') return t('form.failed')
  return i18n.language === 'en' ? error.title : t('form.failed')
}

/** The server's per-field errors, which are in English: on the Japanese site each says "check this field". */
export function serverFieldErrors(error: unknown, t: TFunction): FieldErrors {
  if (!(error instanceof ApiProblem)) return {}
  return Object.fromEntries(Object.entries(error.errors).map(([field, messages]) => [field, i18n.language === 'en' ? messages[0] : t('form.field')]))
}

/** Moves focus to the first field with an error, in the order the fields appear on the page. */
export function focusFirstError(form: HTMLFormElement | null, errors: FieldErrors) {
  const first = [...(form?.querySelectorAll<HTMLElement>('[data-field]') ?? [])].find((field) => field.dataset.field! in errors)
  // In a calendar or a set of time buttons, the one tab stop; otherwise the first control.
  const target: HTMLElement | null | undefined = first?.querySelector<HTMLElement>('[role="grid"] [tabindex="0"], input:not([disabled]):not([type="hidden"])') ?? first?.querySelector<HTMLElement>('select, textarea, button')
  // A field with nothing to type in (an empty basket) is itself the place to land.
  ;(target ?? (first?.hasAttribute('tabindex') ? first : null))?.focus()
}
