import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../app/api'
import type { Money } from '../../app/types'
import type { Allergen } from '../menu/allergens'

export type Area = 'dining-room' | 'counter' | 'tatami-room'

export type TimeOffer = { time: string; service: string; available: boolean; seatsLeft: number | null }

export type BookingStatus = 'pending-payment' | 'confirmed' | 'arrived' | 'seated' | 'completed' | 'cancelled' | 'no-show' | 'lapsed'

export type NewBooking = {
  area: Area
  date: string
  time: string
  partySize: number
  guest: { name: string; email: string; phone: string }
  language: 'en' | 'ja'
  occasion: string
  allergies: Allergen[]
  dietaryNotes: string
  seatingPreference: string
  notes: string
}

export type CreatedBooking = { reference: string; status: BookingStatus; depositDue: Money; manageToken: string; paymentId: string | null; warnings?: string[] }

export type ManagedBooking = {
  reference: string
  area: Area
  status: BookingStatus
  startsAt: string
  localDate: string
  localTime: string
  partySize: number
  guestName: string
  occasion: string
  allergies: Allergen[]
  depositDue: Money
  depositPaid: Money
  depositLockAt: string
  paymentId: string | null
}

/** Party sizes a guest may book online, per Area (R13–R15). */
export const partySizes: Record<Area, number[]> = {
  'dining-room': [1, 2, 3, 4, 5, 6],
  counter: [1, 2, 3, 4],
  'tatami-room': [4, 5, 6, 7, 8, 9, 10],
}

/** Deposit per guest; the server is authoritative, this only lets the form say what is coming. */
export const depositPerGuest: Record<Area, number> = { 'dining-room': 0, counter: 50, 'tatami-room': 50 }

export const counterCannotServe: Allergen[] = ['fish', 'crustaceans', 'molluscs']

export const useAvailability = (area: Area, date: string, partySize: number) =>
  useQuery({
    queryKey: ['availability', area, date, partySize],
    queryFn: () => api<TimeOffer[]>(`/api/availability?date=${date}&area=${area}&partySize=${partySize}`),
    enabled: date !== '',
    staleTime: 0,
  })

/** The days an Area takes guests within the online booking window; a full day still counts. */
export const useOpenDays = (area: Area) =>
  useQuery({
    queryKey: ['open-days', area],
    queryFn: () => api<{ from: string; to: string; open: string[] }>(`/api/availability/days?area=${area}`),
    select: (days) => ({ ...days, isOpen: (date: string) => days.open.includes(date) }),
  })

export const useJoinWaitlist = () =>
  useMutation({
    mutationFn: (entry: { date: string; service: string; area: Area; partySize: number; name: string; email: string; phone: string }) =>
      api<{ id: string }>('/api/waitlist', { method: 'POST', body: entry }),
  })

export const useCreateBooking = () => useMutation({ mutationFn: (booking: NewBooking) => api<CreatedBooking>('/api/bookings', { method: 'POST', body: booking }) })

export const managedKey = (token: string) => ['booking', token] as const

export const useManagedBooking = (token: string) => useQuery({ queryKey: managedKey(token), queryFn: () => api<ManagedBooking>(`/api/bookings/manage/${token}`) })

export function useCancelBooking(token: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ status: BookingStatus; refunded: Money }>(`/api/bookings/manage/${token}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: managedKey(token) }),
  })
}

export type ChangeResult = { status: BookingStatus; depositChange: { due: Money; refund: Money }; paymentId: string | null }

export function useChangeBooking(token: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (change: { date: string; time: string; partySize: number }) => api<ChangeResult>(`/api/bookings/manage/${token}`, { method: 'PATCH', body: change }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: managedKey(token) }),
  })
}

export type PaymentView = {
  id: string
  purpose?: 'booking-deposit' | 'order' | 'catering-deposit' | 'catering-balance'
  amount: Money
  /** What it pays for, in the restaurant's local date and time. */
  for?: { reference: string; date: string; time: string; area: Area | null; partySize: number | null; method: 'delivery' | 'takeaway' | null; refundableUntil?: string | null; /** Until when the booking or order is held for this payment. */ payBy?: string | null } | null
  description: string
  status: 'pending' | 'approved' | 'declined' | 'expired'
}

/** Marks a booking as just made, so its page opens with "You are booked" once, not on every later visit. */
export const markJustBooked = (token: string) => {
  try {
    sessionStorage.setItem(`toka:booked:${token}`, '1')
  } catch {
    // Without storage the page simply shows its usual title.
  }
}

/** Whether the booking was just made in this tab; reading it clears it. */
export const takeJustBooked = (token: string) => {
  try {
    const was = sessionStorage.getItem(`toka:booked:${token}`) === '1'
    sessionStorage.removeItem(`toka:booked:${token}`)
    return was
  } catch {
    return false
  }
}

/** Shared with route loaders, which start it before the page's code has arrived. */
export const restaurantQuery = {
  queryKey: ['restaurant'],
  queryFn: () => api<{ name: string; currency: string; timeZone: string; demo: boolean; scenarios?: boolean }>('/api/restaurant'),
  staleTime: Infinity,
}

export const useRestaurant = () => useQuery(restaurantQuery)

/**
 * Where the pay page returns the guest: their booking or their order. The path carries a private
 * token, so it travels in session storage rather than the URL, out of browser history and logs.
 */
const paymentKey = (paymentId: string) => `toka.payment.${paymentId}`

export function rememberPaymentFor(paymentId: string, returnPath: string) {
  try {
    sessionStorage.setItem(paymentKey(paymentId), returnPath)
  } catch {
    // Storage blocked: the guest returns through the link in their email instead.
  }
}

export function returnPathForPayment(paymentId: string): string | undefined {
  try {
    return sessionStorage.getItem(paymentKey(paymentId)) ?? undefined
  } catch {
    return undefined
  }
}
