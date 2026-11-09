import { describe, expect, it } from 'vitest'
import { microSeasonOn } from './microSeasons'

const day = (iso: string) => new Date(`${iso}T12:00:00`)

describe('microSeasonOn', () => {
  it('finds the Micro-season a date falls in, with its first and last day', () => {
    const season = microSeasonOn(day('2026-11-03'))

    expect(season.name).toBe('楓蔦黄')
    expect(season.english).toBe('Maple leaves and ivy turn yellow')
    expect(season.start).toEqual({ month: 11, day: 2 })
    expect(season.end).toEqual({ month: 11, day: 6 })
  })

  it('starts a new Micro-season on its first day', () => {
    expect(microSeasonOn(day('2026-11-07')).name).toBe('山茶始開')
    expect(microSeasonOn(day('2026-11-07')).kana).toBe('つばきはじめてひらく')
  })

  it('carries the last season of the year across New Year', () => {
    expect(microSeasonOn(day('2027-01-02')).name).toBe('雪下出麦')
    expect(microSeasonOn(day('2026-12-31')).name).toBe('雪下出麦')
  })

  it('places the days before the start of spring in the last winter season', () => {
    expect(microSeasonOn(day('2026-02-03')).name).toBe('鶏始乳')
    expect(microSeasonOn(day('2026-02-04')).name).toBe('東風解凍')
  })
})
