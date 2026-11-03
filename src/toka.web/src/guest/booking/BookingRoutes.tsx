import { useParams, useSearch } from '@tanstack/react-router'
import { ManageBookingPage } from './ManageBookingPage'
import { PayPage } from './PayPage'

export function PayRoute() {
  const { paymentId } = useParams({ from: '/guest/pay/$paymentId' })
  const { booking } = useSearch({ from: '/guest/pay/$paymentId' })
  return <PayPage paymentId={paymentId} bookingToken={booking} />
}

export function ManageBookingRoute() {
  const { token } = useParams({ from: '/guest/booking/$token' })
  return <ManageBookingPage token={token} />
}
