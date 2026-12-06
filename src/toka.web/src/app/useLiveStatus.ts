import { useEffect, useState } from 'react'
import { watchConnection, type LiveStatus } from './live'

/** Where a hub's connection stands, for a screen that says whether it is live. */
export function useLiveStatus(path: string) {
  const [status, setStatus] = useState<LiveStatus>('connecting')
  useEffect(() => watchConnection(path, setStatus), [path])
  return status
}
