export interface Slot {
  readonly page: number
  readonly x: number
  readonly y: number
}

interface Shelf {
  readonly page: number
  readonly y: number
  readonly height: number
  /** Where the next rectangle goes. */
  x: number
}

/** Shelf heights are rounded up to this, so glyphs of similar height share shelves. */
const HEIGHT_STEP = 4
/** A shelf may be this much higher than a rectangle before a new shelf is opened for it. */
const MAX_WASTE = 1.5

/** Packs small rectangles into square pages, in rows ("shelves"). Nothing can be freed except everything. */
export class ShelfPacker {
  readonly #pageSize: number
  #shelves: Shelf[] = []
  /** First unused row of each page. */
  #used: number[] = []

  constructor(pageSize: number) {
    this.#pageSize = pageSize
  }

  setPages(count: number): void {
    while (this.#used.length < count) this.#used.push(0)
  }

  clear(): void {
    this.#shelves = []
    this.#used.fill(0)
  }

  /** Null when no page has room. */
  place(width: number, height: number): Slot | null {
    const shelf = this.#bestShelf(width, height, height * MAX_WASTE + HEIGHT_STEP) ?? this.#openShelf(width, height) ?? this.#bestShelf(width, height, Infinity)
    if (shelf === undefined) return null
    const slot = { page: shelf.page, x: shelf.x, y: shelf.y }
    shelf.x += width
    return slot
  }

  #bestShelf(width: number, height: number, maxHeight: number): Shelf | undefined {
    let best: Shelf | undefined
    for (const shelf of this.#shelves) {
      if (shelf.height < height || shelf.height > maxHeight || shelf.x + width > this.#pageSize) continue
      if (best === undefined || shelf.height < best.height) best = shelf
    }
    return best
  }

  #openShelf(width: number, height: number): Shelf | undefined {
    if (width > this.#pageSize) return undefined
    const page = this.#used.findIndex((used) => used + height <= this.#pageSize)
    const y = this.#used[page]
    if (y === undefined) return undefined
    const shelf: Shelf = { page, y, height: Math.min(this.#pageSize - y, Math.ceil(height / HEIGHT_STEP) * HEIGHT_STEP), x: 0 }
    this.#used[page] = y + shelf.height
    this.#shelves.push(shelf)
    return shelf
  }
}
