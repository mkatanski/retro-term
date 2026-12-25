import type { Pen } from '../../gpu/pictures'
import type { Figure, FigureInput, Plot } from './plot'

/** Width, height and distance of a cell, in units: its proportions are those of the terminal's. */
const [WIDTH, HEIGHT, GAP] = [2.6, 5.4, 2.4]

/** Two pairs of signs in their cells, `->` and `!=`, drawn as they come or as one sign over both cells. */
function draw(plot: Plot, joined: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(4 * WIDTH + GAP + 1.5, HEIGHT + 2)
  const span = (4 * WIDTH + GAP) * u
  const pen: Pen = { width: 3, light: 1.8 }
  for (const pair of [0, 1]) {
    const x = cx - span / 2 + pair * (2 * WIDTH + GAP) * u
    const [w, top] = [WIDTH * u, cy - (HEIGHT * u) / 2]
    s.strokes.rect(x, top, 2 * w, HEIGHT * u, { width: 1.5, light: 0.7 })
    if (!joined) s.strokes.line(x + w, top, x + w, top + HEIGHT * u, { width: 1.5, light: 0.7 })
    const at = (share: number): number => x + 2 * w * share
    if (pair === 0) {
      const tip = at(joined ? 0.9 : 0.88)
      const head = u * (joined ? 1.1 : 0.9)
      s.strokes.line(at(joined ? 0.1 : 0.12), cy, joined ? tip : at(0.38), cy, pen)
      s.strokes.polyline([[tip - head, cy - head], [tip, cy], [tip - head, cy + head]], pen)
    } else {
      const [from, to] = joined ? [at(0.14), at(0.86)] : [at(0.62), at(0.88)]
      for (const side of [-1, 1]) s.strokes.line(from, cy + side * u * 0.5, to, cy + side * u * 0.5, pen)
      if (joined) s.strokes.line(at(0.62), cy - u * 1.5, at(0.38), cy + u * 1.5, pen)
      else {
        s.strokes.line(at(0.25), cy - u * 1.6, at(0.25), cy + u * 0.4, pen)
        s.strokes.dot(at(0.25), cy + u * 1.3, { width: s.exact(u * 0.4), light: 1.8 })
      }
    }
  }
}

export function ligature({ settings }: FigureInput): Figure {
  return { title: 'TWO CELLS', reading: settings.ligatures ? 'ONE SIGN' : 'TWO SIGNS', draw: (plot) => { draw(plot, settings.ligatures) } }
}
