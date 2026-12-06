import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api } from '../../app/api'
import { subscribe } from '../../app/live'

export type Ticket = {
  id: string
  reference: string
  status: string
  method: 'delivery' | 'takeaway'
  slotTime: string
  guestName: string
  guestPhone: string
  address: string
  notes: string
  ageCheck: boolean
  lines: { name: string; quantity: number }[]
}

export const kitchenKey = ['staff', 'kitchen', 'orders'] as const

/** A day's paid orders, live: refreshed whenever the server says an order changed. Shared by the Kitchen Screen and Today. */
export function useKitchenOrders(date: string) {
  const queryClient = useQueryClient()
  useEffect(() => subscribe('/hubs/kitchen', 'OrderChanged', () => void queryClient.invalidateQueries({ queryKey: kitchenKey })), [queryClient])
  return useQuery({ queryKey: [...kitchenKey, date], queryFn: () => api<Ticket[]>(`/api/staff/kitchen/orders?date=${date}`), enabled: date !== '' })
}

/** Orders still in the kitchen's hands. */
export const isOpen = (t: Ticket) => t.status !== 'completed' && t.status !== 'rejected'

/**
 * The stages in the order a ticket moves, each with its own colour, shared by the Kitchen Screen's
 * columns and Today's bar: vermilion for what has just come in and needs an answer, warm slate once
 * accepted, gold on the stove, moss when ready, cerulean on the road. A colour never stands alone:
 * the stage's name and count go with it.
 */
export const kitchenStages = [
  { status: 'placed', title: 'New', short: 'New', accent: 'bg-shu-ink' },
  { status: 'accepted', title: 'Accepted', short: 'Accepted', accent: 'bg-muted' },
  { status: 'preparing', title: 'Preparing', short: 'Preparing', accent: 'bg-stage-preparing' },
  { status: 'ready', title: 'Ready', short: 'Ready', accent: 'bg-success' },
  { status: 'out-for-delivery', title: 'Out for delivery', short: 'Out', accent: 'bg-info' },
]
