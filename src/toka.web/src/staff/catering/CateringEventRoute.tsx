import { useParams } from '@tanstack/react-router'
import { CateringEventPage } from './CateringEventPage'

export function CateringEventRoute() {
  const { eventId } = useParams({ from: '/staff/catering/$eventId' })
  return <CateringEventPage key={eventId} eventId={eventId} />
}
