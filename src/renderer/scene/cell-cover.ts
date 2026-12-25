import type { CellGrid } from '../contracts/cell-grid'
import type { GridMetrics } from '../contracts/render'
import type { FlashGuard } from './flash-guard'
import { blank, glowOfCell, type CellArea, type GlowingRun } from './letters'

/** What hides a cell of the terminal. */
const TEXT = 1
const OPAQUE = 2
/** Beyond this one area around all of them does. */
const MOST_AREAS = 64

const NOTHING: readonly CellArea[] = []
const HOW = [{ hidden: false, opaque: false }, { hidden: true, opaque: false }, { hidden: true, opaque: true }] as const
const howOf = (kind: number | undefined): (typeof HOW)[number] => (kind === OPAQUE ? HOW[2] : kind === TEXT ? HOW[1] : HOW[0])

/** The cells of the terminal that the scenes hide, and those that have to stay hidden for a while (NFR-08). */
export class CellCover {
  #cols = 0
  #rows = 0
  #area = 0
  /** As the scenes want it. */
  #kinds = new Uint8Array(0)
  /** As it is shown. */
  #shown = new Uint8Array(0)
  #hasShown = false
  /** The light of their own text. */
  #glows = new Float32Array(0)
  #lit = new Float32Array(0)
  #dimmed = new Float32Array(0)
  #isUsed = false
  #areas: readonly CellArea[] = NOTHING

  /** Nothing is hidden. */
  get isEmpty(): boolean {
    return !this.#hasShown
  }

  /** What nothing of the terminal is seen through: no pictures and no cursor either. */
  get areas(): readonly CellArea[] {
    return this.#areas
  }

  /** Nothing has been hidden yet. */
  forget(): void {
    this.#shown.fill(0)
    this.#hasShown = false
    this.#areas = NOTHING
  }

  /** A new frame, for which nothing is hidden yet. */
  begin({ cols, rows, cellWidth, cellHeight }: GridMetrics): void {
    this.#area = cellWidth * cellHeight
    if (cols !== this.#cols || rows !== this.#rows) {
      this.#cols = cols
      this.#rows = rows
      const count = cols * rows
      this.#kinds = new Uint8Array(count)
      this.#shown = new Uint8Array(count)
      this.#hasShown = false
      this.#areas = NOTHING
      this.#glows = new Float32Array(count)
      this.#lit = new Float32Array(count)
      this.#dimmed = new Float32Array(count)
      this.#isUsed = false
    }
    if (!this.#isUsed) return
    for (const cells of [this.#kinds, this.#glows, this.#lit, this.#dimmed]) cells.fill(0)
    this.#isUsed = false
  }

  /** The cells of an opaque scene. */
  hide({ left, top, right, bottom }: CellArea): void {
    for (let row = top; row < bottom; row += 1) this.#kinds.fill(OPAQUE, row * this.#cols + left, row * this.#cols + right)
    this.#isUsed = true
  }

  /** A text, as far as it lies in these cells. */
  write({ col, row, glows }: GlowingRun, { left, top, right, bottom }: CellArea): void {
    if (row < top || row >= bottom) return
    for (let at = Math.max(col, left); at < Math.min(col + glows.length, right); at += 1) {
      const cell = row * this.#cols + at
      const { glow, lit, dimmed } = glows[at - col] ?? { glow: 0, lit: 0, dimmed: 0 }
      if (this.#kinds[cell] === 0) this.#kinds[cell] = TEXT
      this.#glows[cell] = glow
      this.#lit[cell] = lit
      this.#dimmed[cell] = dimmed
    }
    this.#isUsed = true
  }

  /** Tells the guard what this frame is meant to hide, and how bright that is in the terminal. */
  weigh(guard: FlashGuard, under: CellGrid): void {
    if (!this.#isUsed && !this.#hasShown) return
    for (let cell = 0; cell < this.#kinds.length; cell += 1) {
      const [kind, before] = [this.#kinds[cell], this.#shown[cell]]
      if (kind === 0 && before === 0) continue
      const [is, was] = [howOf(kind), howOf(before)]
      guard.addHidden(cell, this.#area, is, was, is.hidden === was.hidden ? 0 : glowOfCell(under, this.#cellOf(under, cell)))
      if (is.hidden) guard.addCell(cell, this.#area, this.#glows[cell] ?? 0, this.#lit[cell] ?? 0, this.#dimmed[cell] ?? 0)
    }
  }

  /** The guard has judged. True when other cells are hidden than before. */
  settle(guard: FlashGuard): boolean {
    if (!this.#isUsed && !this.#hasShown) return false
    let [isChanged, areChanged] = [false, false]
    this.#hasShown = false
    for (let cell = 0; cell < this.#kinds.length; cell += 1) {
      const [kind = 0, before = 0] = [this.#kinds[cell], this.#shown[cell]]
      const next = kind < before && guard.isHeld(cell) ? before : kind
      this.#hasShown ||= next !== 0
      if (next === before) continue
      isChanged ||= (next === 0) !== (before === 0)
      areChanged ||= next === OPAQUE || before === OPAQUE
      this.#shown[cell] = next
    }
    if (areChanged) this.#areas = this.#outline()
    return isChanged
  }

  /** Takes the text away that is hidden. */
  blank(grid: CellGrid): void {
    const cols = Math.min(this.#cols, grid.cols)
    for (let row = 0; row < Math.min(this.#rows, grid.rows); row += 1) {
      this.#eachStretch(row, (kind) => kind !== 0, (left, right) => { if (left < cols) blank(grid, { left, top: row, right: Math.min(right, cols), bottom: row + 1 }) })
    }
  }

  #cellOf({ cols }: CellGrid, cell: number): number {
    const col = cell % this.#cols
    return col < cols ? Math.floor(cell / this.#cols) * cols + col : -1
  }

  #eachStretch(row: number, isIn: (kind: number) => boolean, visit: (left: number, right: number) => void): void {
    let left = -1
    for (let col = 0; col <= this.#cols; col += 1) {
      const belongs = col < this.#cols && isIn(this.#shown[row * this.#cols + col] ?? 0)
      if (belongs && left < 0) left = col
      if (belongs || left < 0) continue
      visit(left, col)
      left = -1
    }
  }

  /** The opaque cells as rectangles. */
  #outline(): readonly CellArea[] {
    const areas: CellArea[] = []
    /** Those that reach the row above, by their columns. */
    let open = new Map<string, CellArea>()
    for (let row = 0; row < this.#rows; row += 1) {
      const next = new Map<string, CellArea>()
      this.#eachStretch(row, (kind) => kind === OPAQUE, (left, right) => {
        const key = `${left}:${right}`
        next.set(key, { left, top: open.get(key)?.top ?? row, right, bottom: row + 1 })
        open.delete(key)
      })
      areas.push(...open.values())
      open = next
    }
    areas.push(...open.values())
    if (areas.length <= MOST_AREAS) return areas
    return [areas.reduce((all, area) => ({
      left: Math.min(all.left, area.left), top: Math.min(all.top, area.top), right: Math.max(all.right, area.right), bottom: Math.max(all.bottom, area.bottom),
    }))]
  }
}
