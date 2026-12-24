import { createBitmap, fillRect, type CoverageBitmap } from './coverage-bitmap'
import type { CellBox } from './grid-metrics'

const FIRST = 0x2580
const LAST = 0x259f

/** Quadrants of U+2596-259F as bits: 1 upper left, 2 upper right, 4 lower left, 8 lower right. */
const QUADRANTS = [4, 8, 1, 13, 9, 7, 11, 2, 6, 14] as const
const SHADES: ReadonlyMap<number, number> = new Map([[0x2591, 64], [0x2592, 128], [0x2593, 191]])

/** U+2580-259F at exactly the cell size, or null for any other character. */
export function drawBlockElement(code: number, { width, height }: CellBox): CoverageBitmap | null {
  if (code < FIRST || code > LAST) return null
  const bitmap = createBitmap(width, height)
  const fromLeft = (eighths: number): number => Math.max(1, Math.round((width * eighths) / 8))
  const fromTop = (eighths: number): number => height - Math.max(1, Math.round((height * (8 - eighths)) / 8))
  const shade = SHADES.get(code)

  if (shade !== undefined) bitmap.data.fill(shade)
  else if (code === 0x2580) fillRect(bitmap, 0, 0, width, fromTop(4))
  else if (code <= 0x2588) fillRect(bitmap, 0, code === 0x2588 ? 0 : fromTop(0x2588 - code), width, height)
  else if (code <= 0x258f) fillRect(bitmap, 0, 0, fromLeft(0x2590 - code), height)
  else if (code === 0x2590) fillRect(bitmap, fromLeft(4), 0, width, height)
  else if (code === 0x2594) fillRect(bitmap, 0, 0, width, Math.max(1, Math.round(height / 8)))
  else if (code === 0x2595) fillRect(bitmap, width - fromLeft(1), 0, width, height)
  else {
    const quadrants = QUADRANTS[code - 0x2596] ?? 0
    const [middleX, middleY] = [fromLeft(4), fromTop(4)]
    if (quadrants & 1) fillRect(bitmap, 0, 0, middleX, middleY)
    if (quadrants & 2) fillRect(bitmap, middleX, 0, width, middleY)
    if (quadrants & 4) fillRect(bitmap, 0, middleY, middleX, height)
    if (quadrants & 8) fillRect(bitmap, middleX, middleY, width, height)
  }
  return bitmap
}
