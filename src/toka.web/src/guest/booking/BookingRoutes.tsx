import { useParams } from '@tanstack/react-router'
import { returnPathForPayment } from './bookingApi'
import { ManageBookingPage } from './ManageBookingPage'
import { PayPage } from './PayPage'
import { TrackOrderPage } from '../order/TrackOrderPage'

export function PayRoute() {
  const { paymentId } = useParams({ from: '/guest/pay/$paymentId' })
  return <PayPage paymentId={paymentId} returnTo={returnPathForPayment(paymentId)} />
}

export function TrackOrderRoute() {
  const { token } = useParams({ from: '/guest/order/$token' })
  return <TrackOrderPage token={token} />
}

export function ManageBookingRoute() {
  const { token } = useParams({ from: '/guest/booking/$token' })
  return <ManageBookingPage token={token} />
}
