import { useNavigate, useSearch } from '@tanstack/react-router'
import { useState } from 'react'
import { FloorPage } from './FloorPage'

const localToday = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/** The floor for the date in the URL (?date=), so a host can bookmark or share a day. */
export function FloorRoute() {
  const search = useSearch({ from: '/staff/floor' })
  const navigate = useNavigate()
  const [today] = useState(localToday)
  return <FloorPage date={search.date ?? today} onDateChange={(date) => void navigate({ to: '/staff/floor', search: { date } })} />
}
