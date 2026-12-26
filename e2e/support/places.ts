import type { Terminal } from './terminal'

export interface Place {
  readonly col: number
  readonly row: number
  readonly cols: number
  readonly rows: number
}

export const pictures = async (term: Terminal): Promise<number> => (await term.stats()).images.length

/** Where the pictures are, in cells. */
export async function placesOf(term: Terminal): Promise<Place[]> {
  const { images, metrics } = await term.stats()
  const round = (value: number): number => Math.round(value * 100) / 100
  return images.map(({ x, y, width, height }) => ({
    col: round((x - metrics.originX) / metrics.cellWidth),
    row: round((y - metrics.originY) / metrics.cellHeight),
    cols: round(width / metrics.cellWidth),
    rows: round(height / metrics.cellHeight),
  }))
}

/** Pixels of the pictures' own that make up this many cells. */
export async function sizeOf(term: Terminal, cols: number, rows: number): Promise<[width: number, height: number]> {
  const { cellWidth, cellHeight } = (await term.stats()).metrics
  const dpr = await term.page.evaluate(() => window.devicePixelRatio)
  return [Math.round(cols * cellWidth * dpr), Math.round(rows * cellHeight * dpr)]
}
