import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../../app/api'
import type { Money } from '../../app/types'

export type Method = 'delivery' | 'takeaway'

export type BasketItem = { dishId: string; quantity: number }

export type PricedBasket = {
  lines: { dishId: string | null; kind: string; name: string; quantity: number; unitPrice: Money; gross: Money }[]
  subtotal: Money
  deliveryFee: Money
  total: Money
  minimumOrder: Money | null
  distanceKm: number | null
  problems: { code: string; message: string; dishId: string | null }[]
  requiresAgeCheck: boolean
}

export type SlotOffer = { time: string; available: boolean; ordersLeft: number }

export type OrderRequest = {
  method: Method
  date: string
  slot: string
  items: BasketItem[]
  expectedTotal: number
  guest: { name: string; email: string; phone: string }
  street: string
  postcode: string
  ageConfirmed: boolean
  notes: string
  language: 'en' | 'ja'
}

export type PlacedOrder = { id: string; reference: string; status: string; slotTime: string; total: Money; paymentId: string | null; trackingToken: string | null }

export type TrackedOrder = {
  reference: string
  status: string
  method: Method
  date: string
  slotTime: string
  lines: { kind: string; name: string; names: { en: string; ja: string } | null; quantity: number; gross: Money }[]
  total: Money
  paymentId: string | null
  /** The delivery address, for a delivery. */
  address: string | null
}

/** The server prices every basket (R35); the page only shows what it says. */
export const useBasketQuote = (method: Method, postcode: string, items: BasketItem[]) =>
  useQuery({
    queryKey: ['basket', method, postcode, items],
    queryFn: () => api<PricedBasket>('/api/baskets/quote', { method: 'POST', body: { method, postcode: postcode || null, items } }),
    enabled: items.length > 0,
    placeholderData: (previous) => previous,
  })

export const useSlots = (date: string, method: Method) =>
  useQuery({ queryKey: ['slots', date, method], queryFn: () => api<SlotOffer[]>(`/api/fulfilment-slots?date=${date}&method=${method}`), enabled: date !== '' })

/** Sends the order with an Idempotency-Key, so a retry after a timeout never places it twice (R36). */
export const useSubmitOrder = () =>
  useMutation({
    mutationFn: ({ key, order }: { key: string; order: OrderRequest }) =>
      api<PlacedOrder>('/api/orders', { method: 'POST', body: order, headers: { 'Idempotency-Key': key } }),
  })

export const useTrackedOrder = (token: string) =>
  useQuery({ queryKey: ['order', token], queryFn: () => api<TrackedOrder>(`/api/orders/track/${token}`) })
