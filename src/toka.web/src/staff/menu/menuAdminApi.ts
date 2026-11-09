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

export type SetMenuKind = 'kaiseki' | 'omakase'

export type AdminSetMenu = {
  id: string
  name: Localized
  description: Localized
  kind: SetMenuKind
  grossPricePerGuest: Money
  netPricePerGuest: Money
  allergens: string[]
  /** In serving order. */
  courses: { position: number; courseName: Localized | null; dish: AdminDish }[]
  /**
   * The API does not send (or take) one yet: every Set Menu is sold at the food rate, the
   * default of SetMenu.VatCategoryCode. Read through `setMenuVatCategory`.
   */
  vatCategory?: string
}

export type SetMenuInput = {
  name: Localized
  description: Localized
  kind: SetMenuKind
  grossPricePerGuest: number
  vatCategory: string
  /** In serving order; a course name is given in both languages or not at all. */
  courses: { dishId: string; courseName: Localized | null }[]
}

export const setMenuKinds: { code: SetMenuKind; label: string }[] = [
  { code: 'kaiseki', label: 'Kaiseki' },
  { code: 'omakase', label: 'Omakase' },
]

export const setMenuVatCategory = (setMenu?: AdminSetMenu) => setMenu?.vatCategory ?? 'food'

const menuKey = ['staff', 'menu'] as const
const dishesKey = [...menuKey, 'dishes'] as const
const setMenusKey = [...menuKey, 'set-menus'] as const

export const useMenuSections = () =>
  useQuery({ queryKey: [...menuKey, 'sections'], queryFn: () => api<MenuSection[]>('/api/staff/menu/sections') })

export const useDishes = () => useQuery({ queryKey: dishesKey, queryFn: () => api<AdminDish[]>('/api/staff/menu/dishes') })

export const useSetMenus = () => useQuery({ queryKey: setMenusKey, queryFn: () => api<AdminSetMenu[]>('/api/staff/menu/set-menus') })

export const useVatCategories = () =>
  useQuery({ queryKey: ['staff', 'settings'], queryFn: () => api<Settings>('/api/staff/settings'), select: (s) => s.vatCategories })

/** A Dish change shows in the Set Menus that serve it too (their courses, prices and allergens). */
function useMenuMutation<TVariables, TResult>(fn: (variables: TVariables) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: menuKey }), queryClient.invalidateQueries({ queryKey: ['staff', 'costing'] })]),
  })
}

export const useSaveDish = () =>
  useMenuMutation(({ id, input }: { id?: string; input: DishInput }) =>
    id ? api<AdminDish>(`/api/staff/menu/dishes/${id}`, { method: 'PUT', body: input }) : api<AdminDish>('/api/staff/menu/dishes', { method: 'POST', body: input }),
  )

export const useArchiveDish = () => useMenuMutation((id: string) => api<void>(`/api/staff/menu/dishes/${id}`, { method: 'DELETE' }))

export const useSaveSetMenu = () =>
  useMenuMutation(({ id, input }: { id?: string; input: SetMenuInput }) =>
    id
      ? api<AdminSetMenu>(`/api/staff/menu/set-menus/${id}`, { method: 'PUT', body: input })
      : api<AdminSetMenu>('/api/staff/menu/set-menus', { method: 'POST', body: input }),
  )

export const useArchiveSetMenu = () => useMenuMutation((id: string) => api<void>(`/api/staff/menu/set-menus/${id}`, { method: 'DELETE' }))
