import { createBitmap, fillShape, type CoverageBitmap } from './coverage-bitmap'
import type { CellBox } from './grid-metrics'

const FIRST = 0xe0b0
const LAST = 0xe0b3

/** Powerline separators U+E0B0-E0B3 at exactly the cell size, or null for any other character. */
export function drawPowerline(code: number, { width, height, pixel }: CellBox): CoverageBitmap | null {
  if (code < FIRST || code > LAST) return null
  const bitmap = createBitmap(width, height)
  const pointsLeft = code >= 0xe0b2
  const outline = (code - FIRST) % 2 === 1
  // Horizontal thickness that gives the slanted line the thickness of a light box line.
  const stroke = (Math.max(1, Math.round(pixel * 0.75)) * Math.hypot(2 * width, height)) / height
  fillShape(bitmap, (x, y) => {
    const fromBase = pointsLeft ? width - x : x
    const edge = width * (1 - Math.abs((2 * y) / height - 1))
    return fromBase < edge && (!outline || fromBase > edge - stroke)
  })
  return bitmap
}
