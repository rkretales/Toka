import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { subscribe } from '../../app/live'
import { api } from '../../app/api'
import type { Allergen } from './allergens'

import type { Localized, Money } from '../../app/types'

export type PublicDish = { id: string; name: Localized; description: Localized; grossPrice: Money; allergens: Allergen[]; soldOut: boolean }
export type PublicSection = { id: string; name: Localized; kind: 'food' | 'drink'; dishes: PublicDish[] }
export type PublicCourse = { position: number; courseName: Localized | null; dish: Localized }
export type PublicSetMenu = {
  id: string
  name: Localized
  description: Localized
  kind: 'kaiseki' | 'omakase'
  grossPricePerGuest: Money
  allergens: Allergen[]
  courses: PublicCourse[]
}
export type PublicMenu = { sections: PublicSection[]; setMenus: PublicSetMenu[] }

export type MenuChannel = 'dine-in' | 'online'

export function usePublicMenu(channel: MenuChannel) {
  const queryClient = useQueryClient()
  // When the kitchen marks a dish Sold Out, open menus refetch rather than wait for staleness.
  useEffect(() => {
    const refetch = () => void queryClient.invalidateQueries({ queryKey: ['menu'] })
    const offAvailability = subscribe('/hubs/menu', 'DishAvailabilityChanged', refetch)
    const offChanges = subscribe('/hubs/menu', 'MenuChanged', refetch)
    return () => {
      offAvailability()
      offChanges()
    }
  }, [queryClient])
  return useQuery({
    queryKey: ['menu', channel],
    queryFn: () => api<PublicMenu>(`/api/menu?channel=${channel}`),
  })
}
