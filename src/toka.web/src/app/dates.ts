/**
 * Calendar arithmetic on plain dates (yyyy-mm-dd). Dates are read and written in UTC so a browser
 * in another time zone, or a summer-time change, never shifts a day.
 */

const parse = (date: string) => new Date(`${date}T00:00:00Z`)
const write = (date: Date) => date.toISOString().slice(0, 10)

export const addDays = (date: string, days: number) => {
  const d = parse(date)
  d.setUTCDate(d.getUTCDate() + days)
  return write(d)
}

/** The same day of another month, or that month's last day when it is shorter. */
export const addMonths = (date: string, months: number) => {
  const d = parse(date)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return write(d)
}

export const monthOf = (date: string) => `${date.slice(0, 7)}-01`

/** 0 for Monday through 6 for Sunday: the restaurant's week starts on Monday. */
export const weekdayOf = (date: string) => (parse(date).getUTCDay() + 6) % 7

export const clamp = (date: string, min: string, max: string) => (date < min ? min : date > max ? max : date)

/** The weeks of a month, Monday first, with null where a cell belongs to the month before or after. */
export function weeksOf(month: string): (string | null)[][] {
  const days: (string | null)[] = Array.from({ length: weekdayOf(month) }, () => null)
  for (let day = month; day.slice(0, 7) === month.slice(0, 7); day = addDays(day, 1)) days.push(day)
  while (days.length % 7) days.push(null)
  return Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7))
}

export const formatDate = (date: string, locale: string, options: Intl.DateTimeFormatOptions) =>
  // British and Irish English shorten September to "Sept" beside three-letter "Oct" and "Nov": kept to three, so columns align.
  new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(parse(date)).replace(/\bSept\b/, 'Sep')
