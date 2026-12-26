import type { Pen } from '../../gpu/pictures'
import type { Surface } from '../draw/surface'
import type { Plot } from './plot'

/** Things that more than one figure shows. Lengths are CSS px, `u` is the unit of the figure. */

const DRAWN: Pen = { width: 2, light: 1 }
export const LIT: Pen = { width: 2.5, light: 1.7 }

/** Lines of writing one below the other, as shares of the width. */
export function writing(s: Surface, x: number, y: number, width: number, pitch: number, shares: readonly number[], pen: Pen): void {
  shares.forEach((share, index) => { s.strokes.line(x, y + index * pitch, x + width * share, y + index * pitch, pen) })
}

/** An arrow from left to right; with a bar across its way it stops there. */
export function way(s: Surface, from: number, to: number, y: number, u: number, open: boolean): void {
  const stop = (from + to) / 2
  const tip = open ? to : stop - u * 0.4
  s.strokes.line(from, y, tip, y, LIT)
  s.strokes.polyline([[tip - u * 0.6, y - u * 0.5], [tip, y], [tip - u * 0.6, y + u * 0.5]], LIT)
  if (!open) s.strokes.line(stop, y - u * 1.8, stop, y + u * 1.8, { width: s.heavy(0.16), light: 1.8 })
}

/** A clipboard; `top` is the upper edge of the board, its clip stands out above it. */
export function board(s: Surface, x: number, top: number, width: number, height: number, u: number): void {
  s.strokes.rect(x, top, width, height, DRAWN)
  s.strokes.rect(x + width * 0.3, top - u * 0.55, width * 0.4, u * 1.1, DRAWN)
}

/** A tube that shows something: its frame and the glass in it. */
export function tubeFront(plot: Plot, x: number, y: number, width: number, height: number, u: number, light = 0.9): void {
  const { s } = plot
  s.strokes.rect(x, y, width, height, { width: 2, light })
  const inset = u * 0.35
  s.strokes.rect(x + inset, y + inset, width - 2 * inset, height - 2 * inset, { width: 1.25, light: light / 2 })
  plot.clear(x, y, x + width, y + height)
}

/** The sign of a shell that waits, half a unit high. */
export function promptSign(s: Surface, x: number, y: number, u: number, pen: Pen = LIT): void {
  s.strokes.polyline([[x, y - u * 0.35], [x + u * 0.45, y], [x, y + u * 0.35]], pen)
}

/** A question mark round `x`; `r` is the radius of its bow. */
export function questionMark(s: Surface, x: number, y: number, r: number): void {
  s.strokes.arc(x, y, r, -Math.PI * 0.5, Math.PI * 0.85, LIT)
  s.strokes.line(x, y + r * 0.9, x, y + r * 1.7, LIT)
  s.strokes.dot(x, y + r * 2.5, { width: s.exact(r * 0.47), light: 1.8 })
}
