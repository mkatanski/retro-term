import type { Figure, FigureInput, Plot } from './plot'
import { board, promptSign, questionMark, tubeFront, way, writing } from './shapes'

/** Lengths of the pasted lines, as shares. */
const LINES = [0.8, 0.55, 0.7] as const

function draw(plot: Plot, asks: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 9.5)
  const [w, h] = [u * 5, u * 6.4]
  const [bx, tx, top] = [cx - u * 9, cx + u * 1.2, cy - h / 2]
  board(s, bx, top, w, h, u)
  writing(s, bx + u * 0.7, top + u * 1.7, w - u * 1.4, u * 1.5, LINES, { width: 2, light: 1.2 })
  way(s, bx + w + u * 0.6, tx - u * 0.6, cy, u, true)
  tubeFront(plot, tx, top - u * 0.3, u * 7.8, h + u * 0.6, u)
  if (asks) {
    // The lines wait below the question.
    questionMark(s, tx + u * 3.9, top + u * 1.5, u * 0.7)
    writing(s, tx + u * 1.6, top + u * 4.2, u * 4.6, u * 0.75, LINES, { width: 1.5, light: 0.45 })
    return
  }
  // Every line has gone off by itself, and has answered.
  LINES.forEach((share, index) => {
    const y = top + u * (1.1 + index * 1.9)
    promptSign(s, tx + u * 1.1, y, u)
    s.strokes.line(tx + u * 2.1, y, tx + u * (2.1 + 4.4 * share), y, { width: 2, light: 1.4 })
    s.strokes.line(tx + u * 1.1, y + u * 0.85, tx + u * (1.1 + 5.2 * (1.3 - share)), y + u * 0.85, { width: 1.5, light: 0.5 })
  })
}

/** Lines that come from the clipboard, and whether somebody is asked before they run. */
export function paste({ settings }: FigureInput): Figure {
  const asks = settings.confirmPaste
  return { title: 'SEVERAL LINES PASTED', reading: asks ? 'ASKS FIRST' : 'RUN AT ONCE', draw: (plot) => { draw(plot, asks) } }
}
