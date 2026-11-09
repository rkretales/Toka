import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api } from '../../app/api'
import { subscribe } from '../../app/live'
import type { Money } from '../../app/types'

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

export const statusLabel: Record<FloorStatus, string> = {
  'pending-payment': 'Awaiting deposit',
  confirmed: 'Confirmed',
  arrived: 'Arrived',
  seated: 'Seated',
  completed: 'Completed',
  cancelled: 'Cancelled',
  'no-show': 'No-show',
}
