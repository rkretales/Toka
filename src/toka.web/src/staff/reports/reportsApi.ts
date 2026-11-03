import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../../app/api'
import type { CateringStatus } from '../../guest/catering/cateringApi'

export type Weekday = 'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday'

export type DayRevenue = { date: string; dineIn: number; delivery: number; takeaway: number; catering: number }

export type TopDish = { itemId: string | null; name: string; quantity: number; net: number }

export type OverviewFigures = {
  from: string
  to: string
  netRevenue: number
  byChannel: { dineIn: number; delivery: number; takeaway: number; catering: number }
  byDay: DayRevenue[]
  byService: { service: string; net: number }[]
  covers: number
  spendPerCover: number | null
  averageOrderValue: number | null
  foodCostPercent: number | null
  noShowRate: number | null
  repeatGuestRate: number | null
  topByQuantity: TopDish[]
  topByRevenue: TopDish[]
  busiestHours: { weekday: Weekday; hour: number; covers: number; orders: number }[]
  pipeline: { status: CateringStatus; events: number; value: number }[]
  quoteConversionRate: number | null
}

export type Overview = { currency: string; current: OverviewFigures; previous: OverviewFigures }

export const channels = [
  { key: 'dineIn', label: 'Dine-in', color: 'var(--series-1)' },
  { key: 'delivery', label: 'Delivery', color: 'var(--series-2)' },
  { key: 'takeaway', label: 'Takeaway', color: 'var(--series-3)' },
  { key: 'catering', label: 'Catering', color: 'var(--series-4)' },
] as const

export const useOverview = (from: string, to: string) =>
  useQuery({
    queryKey: ['staff', 'reports', 'overview', from, to],
    queryFn: () => api<Overview>(`/api/staff/reports/overview?from=${from}&to=${to}`),
    enabled: from !== '' && to !== '',
    placeholderData: keepPreviousData,
  })
