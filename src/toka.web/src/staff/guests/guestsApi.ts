import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../app/api'
import type { Money } from '../../app/types'

export type GuestRow = { id: string; name: string; email: string | null; visits: number; lastVisit: string | null; tags: string[]; spend: Money | null }

export type GuestVisit = { reference: string; date: string; localTime: string; area: string; status: string; partySize: number; spend: Money | null }

export type GuestProfile = {
  id: string
  name: string
  email: string | null
  phone: string
  language: string
  tags: string[]
  allergies: string[]
  notes: string
  preferences: string
  marketingConsentAt: string | null
  noShows: number
  spend: Money | null
  history: GuestVisit[]
}

export const useGuestSearch = (search: string) =>
  useQuery({ queryKey: ['staff', 'guests', search], queryFn: () => api<GuestRow[]>(`/api/staff/guests?search=${encodeURIComponent(search)}`) })

export const useGuest = (id: string) => useQuery({ queryKey: ['staff', 'guest', id], queryFn: () => api<GuestProfile>(`/api/staff/guests/${id}`) })

function useGuestMutation<TVariables>(fn: (variables: TVariables) => Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['staff', 'guest'] })
      void queryClient.invalidateQueries({ queryKey: ['staff', 'guests'] })
    },
  })
}

export const useUpdateGuest = (id: string) =>
  useGuestMutation((change: { tags: string[]; allergies: string[]; notes: string; preferences: string }) => api<void>(`/api/staff/guests/${id}`, { method: 'PUT', body: change }))

export const useAnonymiseGuest = (id: string) => useGuestMutation(() => api<void>(`/api/staff/guests/${id}/anonymise`, { method: 'POST' }))

export const useMergeGuest = (id: string) =>
  useGuestMutation((intoGuestId: string) => api<void>(`/api/staff/guests/${id}/merge`, { method: 'POST', body: { intoGuestId } }))

export const tagLabels: Record<string, string> = { vip: 'VIP', press: 'Press', regular: 'Regular' }
