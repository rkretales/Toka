import { useParams } from '@tanstack/react-router'
import { bookingForPayment } from './bookingApi'
import { ManageBookingPage } from './ManageBookingPage'
import { PayPage } from './PayPage'

export function PayRoute() {
  const { paymentId } = useParams({ from: '/guest/pay/$paymentId' })
  return <PayPage paymentId={paymentId} bookingToken={bookingForPayment(paymentId)} />
}

export function ManageBookingRoute() {
  const { token } = useParams({ from: '/guest/booking/$token' })
  return <ManageBookingPage token={token} />
}
