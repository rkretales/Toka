/**
 * How late a guest or an order is, readable at a glance: minutes up to an hour and a half
 * ("45 min"), then hours and minutes ("3 h 08") rather than a count of minutes to divide by sixty.
 */
export const lateness = (minutes: number) => (minutes <= 90 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`)

/** Minutes from one clock time (hh:mm) to a later one the same day. */
export const minutesFrom = (from: string, to: string) => Number(to.slice(0, 2)) * 60 + Number(to.slice(3, 5)) - (Number(from.slice(0, 2)) * 60 + Number(from.slice(3, 5)))
