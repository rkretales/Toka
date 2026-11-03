import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../app/api'
import type { Localized, Money } from '../../app/types'

export type MenuSection = { id: string; name: Localized; kind: 'food' | 'drink'; sortOrder: number }

export type AdminDish = {
  id: string
  sectionId: string
  name: Localized
  description: Localized
  grossPrice: Money
  netPrice: Money
  vatCategory: string
  allergens: string[]
  channels: string[]
  sortOrder: number
  isArchived: boolean
}

export type DishInput = {
  sectionId: string
  name: Localized
  description: Localized
  grossPrice: number
  vatCategory: string
  allergens: string[]
  channels: string[]
}

type Settings = { currency: string; vatCategories: { code: string; name: string; ratePercent: number }[] }

const dishesKey = ['staff', 'menu', 'dishes'] as const

export const useMenuSections = () =>
  useQuery({ queryKey: ['staff', 'menu', 'sections'], queryFn: () => api<MenuSection[]>('/api/staff/menu/sections') })

export const useDishes = () => useQuery({ queryKey: dishesKey, queryFn: () => api<AdminDish[]>('/api/staff/menu/dishes') })

export const useVatCategories = () =>
  useQuery({ queryKey: ['staff', 'settings'], queryFn: () => api<Settings>('/api/staff/settings'), select: (s) => s.vatCategories })

export function useSaveDish() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: DishInput }) =>
      id
        ? api<AdminDish>(`/api/staff/menu/dishes/${id}`, { method: 'PUT', body: input })
        : api<AdminDish>('/api/staff/menu/dishes', { method: 'POST', body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: dishesKey }),
  })
}

export function useArchiveDish() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/api/staff/menu/dishes/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: dishesKey }),
  })
}
