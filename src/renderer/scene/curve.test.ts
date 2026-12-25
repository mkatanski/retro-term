import { describe, expect, it } from 'vitest'
import { TURN, drawArc, piecesOf } from './curve'

const PEN = { width: 1, light: 1 }
type Piece = readonly [number, number, number, number]
const arc = (radius: number, from: number, to: number): Piece[] => {
  const pieces: Piece[] = []
  drawArc({ line: (...[x0, y0, x1, y1]) => pieces.push([x0, y0, x1, y1]) }, 100, 100, radius, from, to, PEN)
  return pieces
}

describe('SCENE-01 round lines', () => {
  it('start straight up and go clockwise', () => {
    const pieces = arc(50, 0, TURN / 4)
    const [first, last] = [pieces[0], pieces.at(-1)]
    expect(first?.slice(0, 2)).toEqual([100, 50])
    expect(last?.[2]).toBeCloseTo(150, 9)
    expect(last?.[3]).toBeCloseTo(100, 9)
  })

  it('are made of pieces that meet and nowhere leave the circle by more than a third of a pixel', () => {
    for (const radius of [3, 20, 150, 900]) {
      const pieces = arc(radius, 0, TURN)
      pieces.forEach(([x0, y0, x1, y1], index) => {
        if (index > 0) expect([x0, y0]).toEqual(pieces[index - 1]?.slice(2))
        expect(radius - Math.hypot((x0 + x1) / 2 - 100, (y0 + y1) / 2 - 100)).toBeLessThan(0.34)
      })
    }
  })

  it('API-08 are made of a bounded number of pieces, whatever their size', () => {
    expect(piecesOf(1e7, TURN)).toBe(256)
    expect(piecesOf(1e7, 50 * TURN)).toBe(256)
    expect(piecesOf(0, TURN)).toBe(16)
    expect(piecesOf(100, 0)).toBe(1)
  })
})
