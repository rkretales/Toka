import { describe, expect, it } from 'vitest'
import { placeLabels } from './placeLabels'

describe('scatter label placement', () => {
  it('puts a label to the right of its dot when there is room', () => {
    const placed = placeLabels([{ id: 'a', x: 50, y: 50, text: 'Tofu' }], { width: 300, height: 200 })
    expect(placed.get('a')).toMatchObject({ side: 'right', x: 56, y: 42 })
  })

  it('moves a label to the left near the right edge, and leaves out one that fits nowhere', () => {
    const placed = placeLabels(
      [
        { id: 'edge', x: 290, y: 100, text: 'Wagyu sirloin' },
        { id: 'first', x: 100, y: 100, text: 'Black cod' },
        { id: 'crowded', x: 101, y: 101, text: 'Black cod, saikyo miso' },
      ],
      { width: 300, height: 200 },
      [{ x: 0, y: 0, w: 300, h: 80 }, { x: 0, y: 122, w: 300, h: 78 }],
    )
    expect(placed.get('edge')!.x + placed.get('edge')!.w).toBeLessThanOrEqual(284)
    expect(placed.has('first')).toBe(true)
    expect(placed.has('crowded')).toBe(false)
  })
})
