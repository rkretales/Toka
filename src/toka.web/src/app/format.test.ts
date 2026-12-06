import { describe, expect, it } from 'vitest'
import { formatMenuPrice, formatMoney } from './format'

const eur = (amount: number) => ({ amount, currency: 'EUR' })

describe('prices', () => {
  it('prints a whole-euro menu price without cents, and keeps cents when there are any', () => {
    expect(formatMenuPrice(eur(24), 'en')).toBe('€24')
    expect(formatMenuPrice(eur(95), 'en')).toBe('€95')
    expect(formatMenuPrice(eur(9.5), 'en')).toBe('€9.50')
    expect(formatMenuPrice(eur(1250), 'en')).toBe('€1,250')
    expect(formatMenuPrice(eur(24), 'ja')).toBe('€24')
  })

  it('keeps money to the cent everywhere else', () => {
    expect(formatMoney(eur(24), 'en')).toBe('€24.00')
  })
})
