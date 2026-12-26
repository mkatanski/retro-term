import type { Surface } from '../draw/surface'
import type { Figure, FigureInput, Plot } from './plot'
import { board, LIT, promptSign, way, writing } from './shapes'

/** Three lines of a terminal with a selected part in the middle one: from `from` to `to`, as shares of the width. */
const [FROM, TO] = [0.22, 0.86]

function selected(s: Surface, x: number, y: number, width: number, u: number): void {
  const pen = { width: 2, light: 0.7 }
  s.strokes.line(x, y, x + width * 0.75, y, pen)
  s.strokes.line(x, y + u * 1.2, x + width * (FROM - 0.06), y + u * 1.2, pen)
  s.strokes.line(x + width * FROM + u * 0.4, y + u * 1.2, x + width * TO - u * 0.4, y + u * 1.2, { width: s.exact(u * 0.8), light: 1 })
  s.strokes.line(x, y + u * 2.4, x + width * 0.6, y + u * 2.4, pen)
}

function drawKey(plot: Plot, copies: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(17, 11)
  selected(s, cx - u * 7.5, cy - u * 4.6, u * 15, u)
  // The key Y.
  const [x, y, size] = [cx - u * 7.5, cy + u * 0.4, u * 3.6]
  s.strokes.rect(x, y, size, size, { width: 2, light: 1 }).line(x, y + size, x + size, y + size, { width: 4, light: 1 })
  const [kx, ky] = [x + size / 2, y + size / 2]
  s.strokes.polyline([[kx - u * 0.8, ky - u * 1], [kx, ky], [kx + u * 0.8, ky - u * 1]], LIT).line(kx, ky, kx, ky + u * 1.1, LIT)
  way(s, x + size + u * 0.7, cx + u * 1.6, ky, u, true)
  const to = cx + u * 2.4
  if (copies) {
    board(s, to, y - u * 0.4, u * 5.1, u * 4.6, u)
    s.strokes.line(to + u * 1.2, ky + u * 0.2, to + u * 3.9, ky + u * 0.2, { width: s.exact(u * 0.8), light: 1 })
    return
  }
  // It lands behind the prompt like any other letter.
  promptSign(s, to + u * 0.4, ky, u, { width: 2, light: 1 })
  s.strokes.polyline([[to + u * 1.6, ky - u * 0.3], [to + u * 2, ky + u * 0.35]], LIT).line(to + u * 2.4, ky - u * 0.3, to + u * 1.7, ky + u * 0.9, LIT)
  s.strokes.line(to + u * 3.2, ky + u * 0.5, to + u * 3.9, ky + u * 0.5, { width: 3, light: 1.7 })
}

/** What the key Y does while something is selected. */
export function selectionKey({ settings }: FigureInput): Figure {
  const copies = settings.selectionKeys
  return { title: 'Y ON A SELECTION', reading: copies ? 'COPIES IT' : 'IS TYPED', draw: (plot) => { drawKey(plot, copies) } }
}

function drawMouse(plot: Plot, copies: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 9)
  const [x, y, width] = [cx - u * 9, cy - u * 1.6, u * 9]
  selected(s, x, y, width, u)
  // The pointer where the button was let go.
  const [px, py] = [x + width * TO + u * 0.1, y + u * 1.5]
  s.strokes.polyline([[px, py], [px, py + u * 2.2], [px + u * 0.6, py + u * 1.7], [px + u * 1.5, py + u * 1.6], [px, py]], LIT)
  const [to, top] = [cx + u * 4, cy - u * 2.8]
  board(s, to, top, u * 5, u * 5.8, u)
  way(s, x + width + u * 0.6, to - u * 0.6, y + u * 1.2, u, copies)
  if (copies) s.strokes.line(to + u * 1.2, y + u * 1.2, to + u * 3.8, y + u * 1.2, { width: s.exact(u * 0.8), light: 1 })
  else writing(s, to + u * 0.9, y + u * 1.2, u * 3.2, u * 0.9, [0.8, 0.5], { width: 1.5, light: 0.35 })
}

/** Whether letting go of the mouse copies; without it the clipboard keeps what it had. */
export function copyOnSelect({ settings }: FigureInput): Figure {
  const copies = settings.copyOnSelect
  return { title: 'THE BUTTON IS LET GO', reading: copies ? 'COPIED' : 'ONLY SELECTED', draw: (plot) => { drawMouse(plot, copies) } }
}
