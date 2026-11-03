import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../../app/api'
import type { Localized, Money } from '../../app/types'

export type CateringPackage = { id: string; name: Localized; description: Localized; pricePerGuest: Money; minGuests: number }

export type Enquiry = {
  eventDate: string
  startTime: string
  guests: number
  packageId: string | null
  address: string
  guest: { name: string; email: string; phone: string }
  message: string
  language: 'en' | 'ja'
}

export const usePackages = () => useQuery({ queryKey: ['catering', 'packages'], queryFn: () => api<CateringPackage[]>('/api/catering/packages') })

export const useSendEnquiry = () => useMutation({ mutationFn: (enquiry: Enquiry) => api<{ reference: string }>('/api/catering/enquiries', { method: 'POST', body: enquiry }) })

export type CateringStatus = 'enquiry' | 'quoted' | 'confirmed' | 'balance-paid' | 'delivered' | 'completed' | 'cancelled' | 'expired'

export type QuoteLine = { name: string; quantity: number; unitPrice: Money; gross: Money }

export type Quote = {
  reference: string
  status: CateringStatus
  eventDate: string
  startTime: string
  guests: number
  address: string
  guestName: string
  language: 'en' | 'ja'
  version: { number: number; guests: number; lines: QuoteLine[]; total: Money; vat: Money; note: string; expiresAt: string }
  deposit: Money
  depositPaid: Money
  balancePaid: Money
  balance: Money
  balanceDueOn: string
  canAccept: boolean
  canPayBalance: boolean
  canChangeGuests: boolean
  canCancel: boolean
  refundIfCancelled: Money
}

export type PaymentDue = { paymentId: string; amount: Money }

const quoteKey = (token: string) => ['catering', 'quote', token]

export const useQuote = (token: string) => useQuery({ queryKey: quoteKey(token), queryFn: () => api<Quote>(`/api/catering/quotes/${token}`) })

export const useAcceptQuote = (token: string) => useMutation({ mutationFn: () => api<PaymentDue>(`/api/catering/quotes/${token}/accept`, { method: 'POST' }) })
