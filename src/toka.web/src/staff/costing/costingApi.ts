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

export type SetMenuCostRow = {
  setMenuId: string
  name: Localized
  netPrice: number
  cost: number | null
  costIsComplete: boolean
  foodCostPercent: number | null
  targetFoodCostPercent: number
  overTarget: boolean
}

export type RecipeLine = { ingredientId: string | null; prepRecipeId: string | null; quantity: number }

export type PrepRecipe = { id: string; name: string; outputQuantity: number; outputUnit: Ingredient['unit']; lines: RecipeLine[] }

export type PriceListResult = { imported: number; unknownIngredients: string[]; invalidLines: { line: number; message: string }[] }

/** Accepts "12.5" and "12,5"; anything else becomes NaN, which the API rejects as invalid. */
export const parseAmount = (text: string) => (text.trim() === '' ? Number.NaN : Number(text.trim().replace(',', '.')))

export const formatPercent = (value: number | null) => (value === null ? '—' : `${value.toFixed(1)}%`)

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

export const usePrepRecipes = () => useQuery({ queryKey: [...costingKey, 'prep-recipes'], queryFn: () => api<PrepRecipe[]>('/api/staff/costing/prep-recipes') })

export const usePriceHistory = (ingredientId: string) =>
  useQuery({
    queryKey: [...costingKey, 'history', ingredientId],
    queryFn: () => api<{ effectiveFrom: string; pricePerUnit: number }[]>(`/api/staff/costing/ingredients/${ingredientId}/prices`),
  })

export function useSaveRecipe(dishId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (recipe: { lines: RecipeLine[] }) => api<void>(`/api/staff/costing/recipes/${dishId}`, { method: 'PUT', body: recipe }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: costingKey }),
  })
}

export function useCreateIngredient() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { name: string; unit: Ingredient['unit']; yieldPercent: number; pricePerUnit: number; effectiveFrom: string }) =>
      api<{ id: string }>('/api/staff/costing/ingredients', { method: 'POST', body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: costingKey }),
  })
}

export function useImportPriceList() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (csv: string) => api<PriceListResult>('/api/staff/costing/price-list', { method: 'POST', text: { content: csv, type: 'text/csv' } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: costingKey }),
  })
}

export function useSavePrice(ingredientId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (price: NewPrice) => api<void>(`/api/staff/costing/ingredients/${ingredientId}/prices`, { method: 'POST', body: price }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: costingKey }),
  })
}
