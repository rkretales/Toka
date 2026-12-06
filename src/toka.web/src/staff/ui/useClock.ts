import { useEffect, useState } from 'react'
import { nowIn } from '../../app/format'

/**
 * The restaurant's time now (hh:mm), refreshed every half minute, so what is measured against it
 * (a late ticket, the clock in the top bar) moves on its own. Empty until the time zone is known.
 */
export function useClock(timeZone: string | undefined) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), 30_000)
    return () => clearInterval(timer)
  }, [])
  return timeZone ? nowIn(timeZone) : ''
}
