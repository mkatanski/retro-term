import type { MeasureLight } from './frame-light'
import type { PixelRect, ShownImage } from './image-store'
import type { LightGrid } from './light-record'

/** Pixels that may be looked at for one picture, and for all of a frame of the screen: a few milliseconds (NFR-09). */
const MOST_OF_ONE = 160_000
const MOST_OF_ALL = 400_000
const LEAST_OF_ONE = 4_096
/** Numbers kept, four bytes each. A long film is looked at anew in every round. */
const MAX_CELLS = 1024 * 1024

export interface LightView extends Pick<LightGrid, 'cols' | 'rows'> {
  readonly source: PixelRect
}

/** How light the pictures of films are. Remembers what it has looked at: most films are played more than once. */
export class LightBook {
  private readonly measure: MeasureLight
  /** Least recently used first. */
  private readonly grids = new Map<string, LightGrid>()
  private cells = 0
  private left = MOST_OF_ALL
  private isMonochrome = true

  constructor(measure: MeasureLight) {
    this.measure = measure
  }

  /** A new frame of the screen. */
  begin(isMonochrome: boolean): void {
    this.isMonochrome = isMonochrome
    this.left = MOST_OF_ALL
  }

  of({ id, bitmap }: ShownImage, { source, cols, rows }: LightView): LightGrid {
    const key = [id, cols, rows, source.x, source.y, source.width, source.height, this.isMonochrome].join()
    const grid = this.grids.get(key) ?? this.look(bitmap, { source, cols, rows })
    this.grids.delete(key)
    // One that is gone has no light, but its number does not come back either.
    if (bitmap !== null) this.keep(key, grid)
    return grid
  }

  private look(bitmap: ImageBitmap | null, view: LightView): LightGrid {
    const { cols, rows } = view
    if (bitmap === null) return { cols, rows, levels: new Float32Array(cols * rows) }
    const samples = Math.max(LEAST_OF_ONE, Math.min(MOST_OF_ONE, this.left / 2))
    this.left -= samples
    const grid = this.measure(bitmap, { ...view, samples, isMonochrome: this.isMonochrome })
    this.cells += cols * rows
    return grid
  }

  private keep(key: string, grid: LightGrid): void {
    this.grids.set(key, grid)
    for (const [oldest, { cols, rows }] of this.grids) {
      if (this.cells <= MAX_CELLS) return
      this.grids.delete(oldest)
      this.cells -= cols * rows
    }
  }
}
