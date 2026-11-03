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
