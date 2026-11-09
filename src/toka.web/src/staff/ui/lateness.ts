/**
 * How late a guest or an order is, readable at a glance: minutes up to an hour and a half
 * ("45 min"), then hours and minutes ("3 h 08") rather than a count of minutes to divide by sixty.
 */
export const lateness = (minutes: number) => (minutes <= 90 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`)
