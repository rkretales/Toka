import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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

/** The API answers a search fifty guests at a time, A to Z or most recent visit first; `skip` asks for the next fifty. */
export const guestPageSize = 50

/**
 * The guest book, a page at a time: the first fifty matches, then fifty more each time
 * `fetchNextPage` is called, until a short page shows there are no more.
 */
export type GuestOrder = 'recent' | 'name'

export const useGuestBook = (search: string, order: GuestOrder = 'recent') =>
  useInfiniteQuery({
    queryKey: ['staff', 'guests', 'pages', search, order],
    queryFn: ({ pageParam }) => api<GuestRow[]>(`/api/staff/guests?search=${encodeURIComponent(search)}&sort=${order}&skip=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length < guestPageSize ? undefined : pages.length * guestPageSize),
    // Typing a search keeps the old rows on screen until the new ones arrive.
    placeholderData: keepPreviousData,
  })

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
