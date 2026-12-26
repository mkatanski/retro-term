import { HISTORY_LINES } from '@shared/settings'
import type { Figure, FigureInput, Plot } from './plot'
import { tubeFront, writing } from './shapes'

/** Measured: what ten thousand full lines of a channel take. */
const MB_PER_LINE = 18 / 10_000
const LONGEST = Math.max(...HISTORY_LINES)
/** Height of the longest history, in units. */
const TALLEST = 7.5
/** Lines that are drawn for the longest one. */
const DRAWN = 25

/** How high a history stands: by its root, or the short ones could not be told apart. */
const heightOf = (lines: number): number => TALLEST * Math.sqrt(lines / LONGEST)

/** The screen, and above it the lines that have left it, up to the mark of the chosen length. */
function draw(plot: Plot, chosen: number): void {
  const { s, cx, cy } = plot
  const u = plot.fit(12, TALLEST + 5.5)
  const [w, h] = [u * 7, u * 3.8]
  const [x, y] = [cx - w / 2, cy + ((TALLEST + 4) * u) / 2 - h]
  tubeFront(plot, x, y, w, h, u, 1.1)
  writing(s, x + u * 0.9, y + u * 1.1, w - u * 1.8, u * 0.75, [0.6, 0.9, 0.4], { width: 2, light: 1.5 })
  const pitch = (TALLEST * u) / DRAWN
  for (let line = 1; line * pitch <= heightOf(chosen) * u; line += 1) {
    const share = 0.45 + 0.5 * Math.abs(Math.sin(line * 2.4))
    s.strokes.line(x + u * 0.9, y - line * pitch - u * 0.1, x + u * 0.9 + (w - u * 1.8) * share, y - line * pitch - u * 0.1, { width: 1.5, light: 0.85 })
  }
  for (const lines of HISTORY_LINES) {
    const [mark, lit] = [y - heightOf(lines) * u - u * 0.25, lines === chosen]
    const from = x + w + u * 0.3
    s.strokes.line(lit ? x : from, mark, from + u * (lit ? 1.6 : 0.8), mark, { width: lit ? 2.5 : 1.5, light: lit ? 1.8 : 0.6 })
  }
}

/** How far back the lines of a channel go. */
export function history({ settings }: FigureInput): Figure {
  const lines = settings.historyLines
  return { title: 'ABOVE THE SCREEN', reading: `${Math.round(lines * MB_PER_LINE)} MB WHEN FULL`, draw: (plot) => { draw(plot, lines) } }
}
