import { describe, expect, it } from 'vitest'
import { lateness } from './lateness'

describe('how late, at a glance', () => {
  it('says minutes up to an hour and a half, then hours and minutes', () => {
    expect(lateness(12)).toBe('12 min')
    expect(lateness(90)).toBe('90 min')
    expect(lateness(91)).toBe('1 h 31')
    expect(lateness(188)).toBe('3 h 08')
    expect(lateness(240)).toBe('4 h 00')
  })
})
