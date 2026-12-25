import type { TextSpan } from '../terminal'

/** Numbers for each match. */
const FIELDS = 4
/** In whole pages nothing is ever copied, however many there are (FIND-04). */
const PAGE = 4096

/** Matches from the top to the bottom, as compact as a screen full of the same letter needs them. */
export class MatchList {
  private pages: Int32Array[] = []
  /** Matches gone from the front of the first page. */
  private skipped = 0
  private size = 0

  get count(): number {
    return this.size
  }

  push({ startLine, startCol, endLine, endCol }: TextSpan): void {
    const place = this.skipped + this.size
    const index = Math.floor(place / PAGE)
    let page = this.pages[index]
    if (page === undefined) {
      page = new Int32Array(PAGE * FIELDS)
      this.pages[index] = page
    }
    page.set([startLine, startCol, endLine, endCol], (place % PAGE) * FIELDS)
    this.size += 1
  }

  at(index: number): TextSpan | null {
    if (index < 0 || index >= this.size) return null
    const field = (offset: number): number => this.field(index, offset)
    return { startLine: field(0), startCol: field(1), endLine: field(2), endCol: field(3) }
  }

  /** How many begin at this place or before it. */
  countUpTo(line: number, col: number): number {
    let low = 0
    let high = this.size
    while (low < high) {
      const middle = (low + high) >> 1
      const startLine = this.field(middle, 0)
      if (startLine < line || (startLine === line && this.field(middle, 1) <= col)) low = middle + 1
      else high = middle
    }
    return low
  }

  /** Forgets those that begin above a line. */
  dropBefore(line: number): void {
    const gone = this.countUpTo(line, -1)
    this.size -= gone
    this.skipped += gone
    const pages = Math.floor(this.skipped / PAGE)
    this.pages.splice(0, pages)
    this.skipped -= pages * PAGE
  }

  /** Forgets all but the first few. */
  truncate(count: number): void {
    this.size = Math.min(this.size, count)
    this.pages.length = Math.min(this.pages.length, Math.ceil((this.skipped + this.size) / PAGE))
  }

  private field(index: number, offset: number): number {
    const place = this.skipped + index
    return this.pages[Math.floor(place / PAGE)]?.[(place % PAGE) * FIELDS + offset] ?? 0
  }
}
