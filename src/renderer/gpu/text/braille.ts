import { createBitmap, fillRect, type CoverageBitmap } from './coverage-bitmap'
import type { CellBox } from './grid-metrics'

const FIRST = 0x2800
const LAST = 0x28ff

/** Column and row of the dot behind each bit of the code point. */
const DOTS = [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [0, 3], [1, 3]] as const

/** U+2800-28FF at exactly the cell size, or null for any other character. Square dots, like the font's own pixels. */
export function drawBraille(code: number, { width, height, pixel }: CellBox): CoverageBitmap | null {
  if (code < FIRST || code > LAST) return null
  const bitmap = createBitmap(width, height)
  const size = Math.max(1, Math.round(pixel * 1.25))
  DOTS.forEach(([column, row], bit) => {
    if ((code & (1 << bit)) === 0) return
    const left = Math.round((width * (2 * column + 1)) / 4 - size / 2)
    const top = Math.round((height * (2 * row + 1)) / 8 - size / 2)
    fillRect(bitmap, left, top, left + size, top + size)
  })
  return bitmap
}
