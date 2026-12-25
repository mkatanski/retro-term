import type { Figure, FigureInput, Plot } from './plot'

type Watched = 'brightness' | 'glow' | 'interference'

const LOOK_FOR: Readonly<Record<Watched, string>> = {
  brightness: 'ALL 8 STEPS SHOULD SHOW',
  glow: 'LINES SHOULD STAY APART',
  interference: 'CIRCLE SHOULD STAND STILL',
}
const STEPS = 8

const isWatched = (row: string | null): row is Watched => row === 'brightness' || row === 'glow' || row === 'interference'

function draw(plot: Plot, watched: Watched | null): void {
  const { s, cx, cells } = plot
  const u = plot.fit(15, 15)
  const radius = u * 7
  // The grey steps are whole cells in the lower half of the circle, so the circle moves by a part of a row to suit them.
  const below = radius * 0.42
  const row = Math.min(cells.row + cells.rows - 2, Math.round((plot.cy + below - s.y(0)) / s.ch - 0.5))
  const room = Math.max(0, plot.height / 2 - radius - 2)
  const cy = plot.cy + Math.max(-room, Math.min(room, s.y(row + 0.5) - below - plot.cy))
  const lit = (part: Watched): boolean => part === watched

  s.strokes.circle(cx, cy, radius, { width: 2, light: lit('interference') ? 1.7 : 0.9 })
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    s.strokes.line(cx + dx * radius, cy + dy * radius, cx + dx * (radius - u * 0.6), cy + dy * (radius - u * 0.6), { width: 2, light: 0.9 })
  }
  // Seven lines that run together: the glow decides how far down they can be told apart.
  const [high, low] = [cy - radius * 0.8, cy + radius * 0.1]
  for (let line = -3; line <= 3; line += 1) {
    s.strokes.line(cx + line * u * 0.95, high, cx + line * u * 0.16, low, { width: 1.5, light: lit('glow') ? 1.9 : 0.8 })
  }
  // Gratings left and right of them, from coarse to fine.
  const gratings = u < plot.unit * 0.7 ? [[-0.62, 0.4], [0.62, 0.2]] as const : [[-0.7, 0.4], [-0.45, 0.3], [0.7, 0.22], [0.45, 0.17]] as const
  for (const [place, pitch] of gratings) {
    for (let line = -2; line <= 2; line += 1) {
      const x = cx + place * radius + line * pitch * u
      s.strokes.line(x, cy - u * 0.8, x, cy + u * 0.3, { width: 1.25, light: lit('glow') ? 1.4 : 0.7 })
    }
  }
  // Eight grey steps.
  const wide = radius > s.cw * 11 ? 2 : 1
  const col = plot.colAt(cx, STEPS * wide)
  for (let step = 0; step < STEPS; step += 1) s.shade(col + step * wide, row, wide, 1, 0.26 + (0.74 * step) / (STEPS - 1))
  plot.hole(col, row, STEPS * wide, 1)
  const gap = 4
  s.strokes.rect(s.x(col) - gap, s.y(row) - gap, STEPS * wide * s.cw + 2 * gap, s.ch + 2 * gap, { width: 1.5, light: lit('brightness') ? 2 : 0.6 })
  if (plot.compact) return
  // Small circles near the corners show whether the edge of the tube is as sharp as its middle.
  const ring = u * 1.1
  const pen = { width: 1.5, light: 0.7 }
  const [dx, dy] = [Math.min(plot.width / 2 - ring - u * 0.6, radius + ring * 1.6), plot.height / 2 - ring - u * 0.6]
  if (dx < radius * 0.9 + ring) return
  for (const x of [cx - dx, cx + dx]) {
    for (const y of [plot.cy - dy, plot.cy + dy]) {
      s.strokes.circle(x, y, ring, pen).line(x - ring * 0.4, y, x + ring * 0.4, y, pen).line(x, y - ring * 0.4, x, y + ring * 0.4, pen)
    }
  }
}

/** A test card: circle, converging lines, gratings, grey steps. The part the focused control changes is lit. */
export function testCard({ row }: FigureInput): Figure {
  const watched = isWatched(row) ? row : null
  return { title: 'TEST CARD', reading: watched === null ? '' : LOOK_FOR[watched], draw: (plot) => { draw(plot, watched) } }
}
