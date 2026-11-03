import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../app/api'
import type { Localized, Money } from '../../app/types'
import type { CateringStatus } from '../../guest/catering/cateringApi'

export type EventRow = {
  id: string
  reference: string
  status: CateringStatus
  eventDate: string
  startTime: string
  guests: number
  guestName: string
  quoteTotal: Money | null
  paid: Money
  balanceDueOn: string
  balanceOverdue: boolean
}

export type StaffLine = { name: string; kind: string; quantity: number; unitGross: Money; gross: Money; net: Money; vatRatePercent: number; cost: Money | null }

export type StaffVersion = { number: number; guests: number; sentAt: string; expiresAt: string; gross: Money; net: Money; vat: Money; cost: Money | null; foodCostPercent: number | null; note: string; lines: StaffLine[] }

export type EventDetail = EventRow & {
  address: string
  packageId: string | null
  guestEmail: string
  guestPhone: string
  guestId: string | null
  message: string
  depositPaid: Money
  balancePaid: Money
  refunded: Money
  versions: StaffVersion[]
}

export type StaffPackage = { package: { id: string; name: Localized; pricePerGuest: Money; minGuests: number }; vatCategory: string; dishIds: string[] }

export type QuoteLineInput = { packageId: string; quantity: number } | { name: string; quantity: number; unitGross: number; vatCategory: string }

export const statusLabels: Record<CateringStatus, string> = {
  enquiry: 'Enquiry',
  quoted: 'Quoted',
  confirmed: 'Confirmed',
  'balance-paid': 'Balance paid',
  delivered: 'Delivered',
  completed: 'Completed',
  cancelled: 'Cancelled',
  expired: 'Expired',
}

export const useCateringEvents = () => useQuery({ queryKey: ['staff', 'catering'], queryFn: () => api<EventRow[]>('/api/staff/catering') })

export const useCateringEvent = (id: string) => useQuery({ queryKey: ['staff', 'catering', id], queryFn: () => api<EventDetail>(`/api/staff/catering/${id}`) })

export const useStaffPackages = () => useQuery({ queryKey: ['staff', 'catering', 'packages'], queryFn: () => api<StaffPackage[]>('/api/staff/catering/packages') })

export function useMoveEvent(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (status: 'delivered' | 'completed' | 'cancelled') => api<void>(`/api/staff/catering/${id}/status`, { method: 'POST', body: { status } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['staff', 'catering'] }),
  })
}

export function useSendQuote(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { lines: QuoteLineInput[]; note: string }) => api<{ number: number; total: Money }>(`/api/staff/catering/${id}/quotes`, { method: 'POST', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['staff', 'catering'] }),
  })
}
