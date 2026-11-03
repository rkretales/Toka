import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../app/api'
import type { Localized } from '../../app/types'

export type DishCostRow = {
  dishId: string
  name: Localized
  kind: 'food' | 'drink'
  netPrice: number
  hasRecipe: boolean
  cost: number | null
  costIsComplete: boolean
  foodCostPercent: number | null
  targetFoodCostPercent: number
  overTarget: boolean
}

export type SetMenuCostRow = { setMenuId: string; name: Localized; netPrice: number; cost: number | null; foodCostPercent: number | null; targetFoodCostPercent: number; overTarget: boolean }

export type CostReport = { on: string; dishes: DishCostRow[]; setMenus: SetMenuCostRow[] }

export type MarginAlert = { kind: 'dish' | 'set-menu'; id: string; name: Localized; foodCostPercent: number; targetFoodCostPercent: number }

export type Ingredient = { id: string; name: string; unit: 'kg' | 'litre' | 'piece' | 'bottle'; yieldPercent: number; currentPrice: number | null; currentPriceFrom: string | null }

export type NewPrice = { pricePerUnit: number; effectiveFrom: string }

export type Affected = {
  kind: 'dish' | 'set-menu'
  id: string
  name: Localized
  foodCostPercentBefore: number | null
  foodCostPercentAfter: number | null
  targetFoodCostPercent: number
  crossesTarget: boolean
}

const costingKey = ['staff', 'costing'] as const

export const useCostReport = () => useQuery({ queryKey: [...costingKey, 'report'], queryFn: () => api<CostReport>('/api/staff/costing/dish-costs') })

export const useMarginAlerts = () => useQuery({ queryKey: [...costingKey, 'alerts'], queryFn: () => api<MarginAlert[]>('/api/staff/costing/alerts') })

export const useIngredients = () => useQuery({ queryKey: [...costingKey, 'ingredients'], queryFn: () => api<Ingredient[]>('/api/staff/costing/ingredients') })

export const usePricePreview = (ingredientId: string) =>
  useMutation({
    mutationFn: (price: NewPrice) => api<{ affected: Affected[] }>(`/api/staff/costing/ingredients/${ingredientId}/prices/preview`, { method: 'POST', body: price }),
  })

export function useSavePrice(ingredientId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (price: NewPrice) => api<void>(`/api/staff/costing/ingredients/${ingredientId}/prices`, { method: 'POST', body: price }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: costingKey }),
  })
}
