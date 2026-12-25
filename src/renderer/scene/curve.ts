import type { Pen } from '../gpu/pictures'
import type { Strokes } from './strokes'

export const TURN = 2 * Math.PI
export const DEGREE = Math.PI / 180

/** How far a straight piece may leave its circle, CSS px. */
const FLATNESS = 0.3
const FEWEST_PIECES = 16
/** Of a whole circle: enough up to a radius of 3 screens. */
const MOST_PIECES = 256

/** Straight pieces of a curve that look round. */
export function piecesOf(radius: number, angle: number): number {
  const step = 2 * Math.acos(Math.max(0, 1 - FLATNESS / Math.max(radius, 1)))
  const turns = Math.min(1, Math.abs(angle) / TURN)
  return Math.max(1, Math.ceil(turns * Math.min(MOST_PIECES, Math.max(FEWEST_PIECES, Math.ceil(TURN / step))) - 1e-9))
}

/** Radians, 0 is straight up, clockwise. */
export function drawArc(list: Strokes, cx: number, cy: number, radius: number, from: number, to: number, pen: Pen): void {
  const pieces = piecesOf(radius, to - from)
  let [x, y] = [cx + radius * Math.sin(from), cy - radius * Math.cos(from)]
  for (let index = 1; index <= pieces; index += 1) {
    const angle = from + ((to - from) * index) / pieces
    const [nextX, nextY] = [cx + radius * Math.sin(angle), cy - radius * Math.cos(angle)]
    list.line(x, y, nextX, nextY, pen)
    x = nextX
    y = nextY
  }
}
