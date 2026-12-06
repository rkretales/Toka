import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api } from '../../app/api'
import { subscribe } from '../../app/live'
import type { Money } from '../../app/types'
import type { Area } from '../../guest/booking/bookingApi'

export type FloorStatus = 'pending-payment' | 'confirmed' | 'arrived' | 'seated' | 'completed' | 'cancelled' | 'no-show'

export type FloorBooking = {
  id: string
  reference: string
  area: 'dining-room' | 'counter' | 'tatami-room'
  localTime: string
  localEndTime: string
  partySize: number
  guestName: string
  status: FloorStatus
  tables: string[]
  allergies: string[]
  dietaryNotes: string
  occasion: string
  seatingPreference: string
  notes: string
  depositPaid: Money | null
  depositSettled: boolean
  isWalkIn: boolean
}

export type FloorResource = { id: string; code: string; area: string; seats: number; x: number; y: number; width: number; height: number }

/** The counter is one bar of eight seats sold by sitting, not a set of Tables. */
export const counterSeats = 8

/** The counter's sittings that day, each with the seats taken (a no-show or cancelled party frees its seats). */
export function counterSittings(bookings: FloorBooking[]) {
  const atCounter = bookings.filter((b) => b.area === 'counter' && b.status !== 'no-show' && b.status !== 'cancelled')
  return [...new Set(atCounter.map((b) => b.localTime))].sort().map((time) => ({ time, taken: atCounter.filter((b) => b.localTime === time).reduce((sum, b) => sum + b.partySize, 0) }))
}

export type FloorTone = 'seated' | 'arrived' | 'next' | 'late' | 'free'

/** A stool at the counter looks as its party's table would: seated, arrived, late or booked next. */
function stoolToneFor(booking: FloorBooking, clock: string | null): FloorTone {
  if (booking.status === 'seated') return 'seated'
  if (booking.status === 'arrived') return 'arrived'
  // A party that has eaten and gone has left its stools free.
  if (booking.status === 'completed') return 'free'
  return clock && booking.localTime < clock ? 'late' : 'next'
}

/** Ordered visual tones for every occupied counter seat at a given sitting. */
export function counterStoolTones(bookings: FloorBooking[], time: string, clock: string | null): Exclude<FloorTone, 'free'>[] {
  return bookings
    .filter((b) => b.area === 'counter' && b.localTime === time && b.status !== 'no-show' && b.status !== 'cancelled')
    .flatMap((b) => Array.from({ length: b.partySize }, () => stoolToneFor(b, clock)))
    .filter((tone): tone is Exclude<FloorTone, 'free'> => tone !== 'free')
    .slice(0, counterSeats)
}

export type WaitlistEntry = { id: string; name: string; email: string; phone: string; service: string; area: string; partySize: number; status: string; canSeatNow: boolean }

export type Bill = { id: string; covers: number; gross: Money; net: Money }

const floorKey = (date: string) => ['staff', 'floor', date] as const

/** A day's floor and waitlist; shared with the floor route's loader, which starts them early. */
export const floorQueries = (date: string) => ({
  day: { queryKey: floorKey(date), queryFn: () => api<{ date: string; bookings: FloorBooking[]; resources: FloorResource[] }>(`/api/staff/floor?date=${date}`) },
  waitlist: { queryKey: [...floorKey(date), 'waitlist'], queryFn: () => api<WaitlistEntry[]>(`/api/staff/waitlist?date=${date}`) },
})

/** The day on the floor, refreshed whenever the server says bookings changed. */
export function useFloor(date: string) {
  const queryClient = useQueryClient()
  useEffect(() => subscribe('/hubs/floor', 'FloorChanged', () => void queryClient.invalidateQueries({ queryKey: ['staff', 'floor'] })), [queryClient])
  const queries = floorQueries(date)
  return { day: useQuery(queries.day), waitlist: useQuery(queries.waitlist) }
}

function useFloorMutation<TVariables, TResult>(fn: (variables: TVariables) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => queryClient.invalidateQueries({ queryKey: ['staff', 'floor'] }) })
}

export const useSetStatus = () =>
  useFloorMutation(({ id, status }: { id: string; status: FloorStatus }) => api<void>(`/api/staff/bookings/${id}/status`, { method: 'POST', body: { status } }))

export const useWalkIn = () =>
  useFloorMutation((walkIn: { area: string; partySize: number; guestName: string }) => api<FloorBooking>('/api/staff/walk-ins', { method: 'POST', body: walkIn }))

export const useWaitlistStatus = () =>
  useFloorMutation(({ id, status }: { id: string; status: 'contacted' | 'booked' | 'removed' }) => api<void>(`/api/staff/waitlist/${id}/status`, { method: 'POST', body: { status } }))

export type BillLine = { dishId: string | null; setMenuId: string | null; quantity: number }

export const useCloseBill = (bookingId: string) =>
  useFloorMutation((bill: { lines: BillLine[]; paymentMethod: 'card' | 'cash' }) => api<Bill>(`/api/staff/bookings/${bookingId}/bill`, { method: 'POST', body: bill }))

/** The smallest party an Area takes, so asking whether it serves on a day never trips the party-size rule. */
const smallestParty: Record<Area, number> = { 'dining-room': 1, counter: 1, 'tatami-room': 4 }

/**
 * Whether an Area serves on a date at all. The staff availability lists no times on a closed day,
 * while a full day still lists its times, as taken. Until the answer for a new date or Area is in,
 * the last answer stands, so a default chosen from it does not flicker.
 */
export const useServesOn = (area: Area, date: string) =>
  useQuery({
    queryKey: ['availability', area, date, smallestParty[area]],
    queryFn: () => api<{ time: string }[]>(`/api/availability?date=${date}&area=${area}&partySize=${smallestParty[area]}`),
    select: (offers) => offers.length > 0,
    placeholderData: keepPreviousData,
  })

export const statusLabel: Record<FloorStatus, string> = {
  'pending-payment': 'Awaiting deposit',
  confirmed: 'Confirmed',
  arrived: 'Arrived',
  seated: 'Seated',
  completed: 'Completed',
  cancelled: 'Cancelled',
  'no-show': 'No-show',
}
