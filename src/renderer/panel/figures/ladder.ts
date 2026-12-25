import { FONT_SIZES } from '@shared/settings'
import type { Figure, FigureInput, Plot } from './plot'

/** Width and height of the cell of the middle size, in units; gap between cells. */
const [WIDTH, HEIGHT, GAP] = [1.2, 3.2, 0.7]
const MIDDLE = 25

function draw(plot: Plot, chosen: number): void {
  const { s, cx, cy } = plot
  const shares = FONT_SIZES.map((size) => size / MIDDLE)
  const across = shares.reduce((sum, share) => sum + share * WIDTH, 0) + GAP * (shares.length - 1)
  const tallest = Math.max(...shares) * HEIGHT
  const u = plot.fit(across + 1.5, tallest + 2)
  const base = cy + (tallest * u) / 2
  let x = cx - (across * u) / 2
  s.strokes.line(x - u * 0.5, base, x + across * u + u * 0.5, base, { width: 1.5, light: 0.7 })
  FONT_SIZES.forEach((size, index) => {
    const share = shares[index] ?? 1
    const [width, height] = [share * WIDTH * u, share * HEIGHT * u]
    const lit = size === chosen
    const pen = { width: lit ? 2.5 : 1.25, light: lit ? 1.8 : 0.55 }
    s.strokes.rect(x, base - height, width, height, pen)
    // A letter in every cell: sizes are easier to judge by a letter than by a box.
    const [fx, fy] = [(share: number): number => x + width * share, (share: number): number => base - height * (1 - share)]
    s.strokes.polyline([[fx(0.2), fy(0.82)], [fx(0.5), fy(0.2)], [fx(0.8), fy(0.82)]], pen).line(fx(0.32), fy(0.6), fx(0.68), fy(0.6), pen)
    x += width + GAP * u
  })
}

/** A ladder of cells in the seven sizes of the terminal's text; the chosen one is lit. */
export function ladder({ settings, machine }: FigureInput): Figure {
  const { cols, rows } = machine.facts.terminal
  return { title: 'TEXT SIZE', reading: `TERMINAL ${cols} x ${rows}`, draw: (plot) => { draw(plot, settings.fontSize) } }
}
