export type Box = { x: number; y: number; w: number; h: number }

export type LabelPoint = { id: string; x: number; y: number; text: string }

/** Where a label sits against its dot; the renderer anchors it at the edge nearest the dot. */
export type Side = 'right' | 'left' | 'above' | 'below'

export type PlacedLabel = Box & { side: Side }

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/**
 * Places a text label next to each point of a scatter, in pixels: to the right of its dot if that
 * is free, else left, above or below. A label that fits nowhere is left out (the table and the
 * hover still name it) rather than drawn over another. Points come most important first, so
 * those keep their labels when space runs out.
 *
 * Widths are estimated from the text length, generously; the renderer anchors each label at the
 * edge facing its dot (see `labelStyle`), so a word wider than estimated grows away from its dot
 * rather than over it.
 */
export function placeLabels(points: LabelPoint[], area: { width: number; height: number }, blocked: Box[] = [], { charWidth = 7, lineHeight = 16, gap = 6, dot = 8 } = {}) {
  const taken: Box[] = [...blocked, ...points.map((p) => ({ x: p.x - dot / 2, y: p.y - dot / 2, w: dot, h: dot }))]
  const placed = new Map<string, PlacedLabel>()
  for (const p of points) {
    const w = p.text.length * charWidth
    const h = lineHeight
    const candidates: PlacedLabel[] = [
      { side: 'right', x: p.x + gap, y: p.y - h / 2, w, h },
      { side: 'left', x: p.x - gap - w, y: p.y - h / 2, w, h },
      { side: 'above', x: p.x - w / 2, y: p.y - gap - h, w, h },
      { side: 'below', x: p.x - w / 2, y: p.y + gap, w, h },
    ]
    const fit = candidates.find((box) => box.x >= 0 && box.y >= 0 && box.x + box.w <= area.width && box.y + box.h <= area.height && !taken.some((t) => overlaps(box, t)))
    if (fit) {
      placed.set(p.id, fit)
      taken.push(fit)
    }
  }
  return placed
}

/** CSS position for a placed label, pinned at the edge that faces its dot. */
export function labelStyle(label: PlacedLabel) {
  if (label.side === 'right') return { left: label.x, top: label.y }
  if (label.side === 'left') return { left: label.x + label.w, top: label.y, transform: 'translateX(-100%)' }
  return { left: label.x + label.w / 2, top: label.y, transform: 'translateX(-50%)' }
}
