import type { Money } from './types'

const locales: Record<string, string> = { en: 'en-IE', ja: 'ja-JP' }

/** The Intl locale for a site language: Irish English (day before month, weeks from Monday) or Japanese. */
export const localeFor = (language: string) => locales[language] ?? 'en-IE'

/** Formats money for the current site language, always with cents: €24.00. */
export function formatMoney(money: Money, language: string) {
  return new Intl.NumberFormat(locales[language] ?? 'en-IE', {
    style: 'currency',
    currency: money.currency,
    minimumFractionDigits: 2,
  }).format(money.amount)
}

/**
 * A price as a menu card prints it: whole euros stand alone (€24, €95), and cents show only when
 * there are any (€9.50). Bills, baskets and totals keep `formatMoney`, always to the cent.
 */
export function formatMenuPrice(money: Money, language: string) {
  const digits = Number.isInteger(money.amount) ? 0 : 2
  return new Intl.NumberFormat(locales[language] ?? 'en-IE', {
    style: 'currency',
    currency: money.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(money.amount)
}

/** The time now (hh:mm, 24-hour) in the restaurant's time zone, not the browser's. */
export const nowIn = (timeZone: string) => new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())

/** Today's date (yyyy-mm-dd) in the restaurant's time zone, not the browser's. */
export const todayIn = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

/**
 * A date (yyyy-mm-dd) on the guest site, in one of two lengths so every page says it the same way:
 * long "Friday 13 November 2026" / 2026年11月13日(金); short "Fri 13 Nov" / 11月13日(金).
 * Irish English, as `localeFor` has it: day before month, and no comma after the weekday.
 */
export function guestDate(date: string, language: string, length: 'long' | 'short') {
  const japanese = language === 'ja'
  const options: Intl.DateTimeFormatOptions =
    length === 'long'
      ? japanese
        ? { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }
        : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
      : japanese
        ? { month: 'long', day: 'numeric', weekday: 'short' }
        : { weekday: 'short', day: 'numeric', month: 'short' }
  const formatter = new Intl.DateTimeFormat(japanese ? 'ja-JP' : 'en-IE', { ...options, timeZone: 'UTC' })
  const when = new Date(`${date}T12:00:00Z`)
  if (japanese) return formatter.format(when)
  // Some engines write "Mon, 9 Nov"; the site writes "Mon 9 Nov", as its date fields do.
  // Irish English shortens September to "Sept"; kept to three letters, as the other months are.
  const part = (type: Intl.DateTimeFormatPartTypes) => (formatter.formatToParts(when).find((p) => p.type === type)?.value ?? '').replace(/^Sept$/, 'Sep')
  return [part('weekday'), part('day'), part('month'), length === 'long' ? part('year') : ''].filter(Boolean).join(' ')
}

/** A date with a time: "Friday 13 November 2026, 12:30" / 2026年11月13日(金) 12:30. */
export const guestDateTime = (date: string, time: string, language: string, length: 'long' | 'short') =>
  `${guestDate(date, language, length)}${language === 'ja' ? ' ' : ', '}${time}`
