import type { Figure, FigureInput, Plot } from './plot'
import { LIT, tubeFront } from './shapes'

/** Letters of the password. */
const LETTERS = 5

/** The way of the keys to the monitor, and the branch at which another program would listen. */
function draw(plot: Plot, guarded: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 11.5)
  const line = cy - u * 2.6
  // Left the keyboard, right the monitor with a dot for every letter.
  const [kx, tx] = [cx - u * 9, cx + u * 2.6]
  s.strokes.rect(kx, line - u * 1.7, u * 5.6, u * 3.4, { width: 2, light: 1 })
  for (let key = 0; key < 12; key += 1) {
    s.strokes.dot(kx + u * (0.95 + (key % 4) * 1.23), line + u * (Math.floor(key / 4) - 1) * 0.95, { width: s.exact(u * 0.5), light: 0.8 })
  }
  tubeFront(plot, tx, line - u * 2.4, u * 6.4, u * 4.8, u)
  const letters = (x: number, y: number, light: number): void => {
    for (let letter = 0; letter < LETTERS; letter += 1) s.strokes.dot(x + letter * u * 0.8, y, { width: s.exact(u * 0.36), light })
  }
  letters(tx + u * 1.6, line, 1.7)
  const [from, to] = [kx + u * 6.2, tx - u * 0.6]
  s.strokes.line(from, line, to, line, LIT).polyline([[to - u * 0.6, line - u * 0.5], [to, line], [to - u * 0.6, line + u * 0.5]], LIT)
  // The other program below.
  const [fork, box] = [(from + to) / 2, cy + u * 2.2]
  s.strokes.rect(fork - u * 3.2, box, u * 6.4, u * 3.2, { width: 2, light: guarded ? 0.45 : 1 })
  s.strokes.line(fork - u * 3.2, box + u * 0.8, fork + u * 3.2, box + u * 0.8, { width: 1.25, light: guarded ? 0.3 : 0.5 })
  if (!guarded) {
    s.strokes.line(fork, line, fork, box - u * 0.4, LIT).polyline([[fork - u * 0.5, box - u], [fork, box - u * 0.4], [fork + u * 0.5, box - u]], LIT)
    letters(fork - u * 1.6, box + u * 2, 1.7)
    return
  }
  // A padlock hangs where the branch would begin.
  const y = cy - u * 0.4
  s.strokes.arc(fork, y, u * 0.6, -Math.PI / 2, Math.PI / 2, LIT)
  for (const side of [-1, 1]) s.strokes.line(fork + side * u * 0.6, y, fork + side * u * 0.6, y + u * 0.5, LIT)
  s.fill(fork - u * 0.95, y + u * 0.5, u * 1.9, u * 1.5)
}

/** Who gets the keys of a password. */
export function padlock({ settings }: FigureInput): Figure {
  const guarded = settings.secureInput
  return { title: 'A PASSWORD IS TYPED', reading: guarded ? 'NOBODY LISTENS' : 'OTHERS MAY LISTEN', draw: (plot) => { draw(plot, guarded) } }
}
