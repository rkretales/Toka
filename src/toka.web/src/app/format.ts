import type { Money } from './types'

const locales: Record<string, string> = { en: 'en-IE', ja: 'ja-JP' }

/** Formats money for the current site language, always with cents: €24.00. */
export function formatMoney(money: Money, language: string) {
  return new Intl.NumberFormat(locales[language] ?? 'en-IE', {
    style: 'currency',
    currency: money.currency,
    minimumFractionDigits: 2,
  }).format(money.amount)
}

/** Today's date (yyyy-mm-dd) in the restaurant's time zone, not the browser's. */
export const todayIn = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
