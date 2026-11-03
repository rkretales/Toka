import { useQuery } from '@tanstack/react-query'
import { api } from '../app/api'

export type StaffSettings = {
  name: string
  currency: string
  timeZone: string
  foodTargetPercent: number
  drinkTargetPercent: number
  vatCategories: { code: string; name: string; ratePercent: number }[]
}

/** Restaurant settings (Manager only). Currency and VAT come from here, never from constants. */
export const useStaffSettings = () =>
  useQuery({ queryKey: ['staff', 'settings'], queryFn: () => api<StaffSettings>('/api/staff/settings'), staleTime: 10 * 60_000 })

/** Formats an amount in the restaurant currency for staff screens (English). */
export function useMoneyFormat() {
  const currency = useStaffSettings().data?.currency ?? 'EUR'
  const format = new Intl.NumberFormat('en-IE', { style: 'currency', currency })
  return (amount: number) => format.format(amount)
}
