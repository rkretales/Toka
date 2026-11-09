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

/** The time now (hh:mm, 24-hour) in the restaurant's time zone, not the browser's. */
export const nowIn = (timeZone: string) => new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())

/** Today's date (yyyy-mm-dd) in the restaurant's time zone, not the browser's. */
export const todayIn = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
