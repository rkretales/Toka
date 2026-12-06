import { describe, expect, it } from 'vitest'
import { familyName } from './familyName'

describe('the family name a table is called by', () => {
  it.each([
    ['Jan de Vries', 'de Vries'],
    ['Vincent van der Berg', 'van der Berg'],
    ['Okada family', 'Okada'],
    ['The de Vries family', 'de Vries'],
    ['Mei Nakamura', 'Nakamura'],
    ['Camille Laurent', 'Laurent'],
    ['Walk-in', 'Walk-in'],
    ['  ', ''],
  ])('%s is %s', (guestName, expected) => {
    expect(familyName(guestName)).toBe(expected)
  })
})
