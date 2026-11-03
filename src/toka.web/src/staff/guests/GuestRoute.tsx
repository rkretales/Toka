import { useParams } from '@tanstack/react-router'
import { GuestProfilePage } from './GuestProfilePage'

export function GuestRoute() {
  const { guestId } = useParams({ from: '/staff/guests/$guestId' })
  return <GuestProfilePage key={guestId} guestId={guestId} />
}
