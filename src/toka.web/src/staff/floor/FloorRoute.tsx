import { useNavigate, useSearch } from '@tanstack/react-router'
import { todayIn } from '../../app/format'
import { useRestaurant } from '../../guest/booking/bookingApi'
import { FloorPage } from './FloorPage'

/** The floor for the date in the URL (?date=), so a host can bookmark or share a day. */
export function FloorRoute() {
  const search = useSearch({ from: '/staff/floor' })
  const navigate = useNavigate()
  const restaurant = useRestaurant()
  if (!search.date && restaurant.isPending) return <p className="text-muted">Loading the floor…</p>
  const today = todayIn(restaurant.data?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone)
  return <FloorPage date={search.date ?? today} onDateChange={(date) => void navigate({ to: '/staff/floor', search: { date } })} />
}
