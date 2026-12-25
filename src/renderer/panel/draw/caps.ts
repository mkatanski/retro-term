import type { Surface } from './surface'

/** Columns between two caps. */
const CAP_GAP = 2

/**
 * Key caps: a thin frame from 0.12 to 0.84 of the row with a heavier lower edge. Returns the column after the last one.
 * `struck` crosses them out.
 */
export function drawCaps(s: Surface, col: number, row: number, names: readonly string[], light: number, struck = false): number {
  let at = col
  for (const name of names) {
    s.text(at, row, name, { hot: light > 1.2, dim: struck })
    const [x, y, width, height] = [s.x(at - 0.6), s.y(row + 0.12), (name.length + 1.2) * s.cw, s.ch * 0.72]
    s.strokes.rect(x, y, width, height, { width: 1.25, light: light * 0.6 })
    s.strokes.line(x + 1, y + height, x + width - 1, y + height, { width: 3, light: light * 0.6 })
    at += name.length + CAP_GAP
  }
  const end = at - CAP_GAP
  if (struck && names.length > 0) s.strokes.line(s.x(col - 1), s.y(row + 0.48), s.x(end + 1), s.y(row + 0.48), { width: 2.5, light: 2 })
  return end + 0.6
}
