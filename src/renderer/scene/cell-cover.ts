import type { PhosphorId } from '@shared/settings'
import type { CellGrid } from '../contracts/cell-grid'
import type { GridMetrics } from '../contracts/render'
import type { FlashGuard } from './flash-guard'
import { TerminalLight, blank, faintGlowOf, makeFaint, type CellArea, type CellLight, type GlowingRun } from './letters'

/** What hides a cell of the terminal. */
const TEXT = 1
const OPAQUE = 2
/** What is faint in a cell that has been let go: its text, and the pictures behind it. */
const FAINT_TEXT = 1
const FAINT_PICTURES = 2
/** Beyond this one area around all of them does. */
const MOST_AREAS = 64

const NOTHING: readonly CellArea[] = []
const HOW = [{ hidden: false, opaque: false }, { hidden: true, opaque: false }, { hidden: true, opaque: true }] as const
/** What does not shine in a cell, whether a scene hides it or it is faint. */
const howOf = (kind: number, faint = 0): (typeof HOW)[number] =>
  (kind === OPAQUE || (faint & FAINT_PICTURES) !== 0 ? HOW[2] : kind === TEXT || faint !== 0 ? HOW[1] : HOW[0])

/**
 * The cells of the terminal that the scenes hide, and those that must not light up yet (NFR-08). These stay hidden, but
 * where that is not for their scene to do any more, since its program has another part of the screen (REMOTE-42), they are
 * the terminal's own again, only faint.
 */
export class CellCover {
  #cols = 0
  #rows = 0
  #area = 0
  /** As the scenes want it. */
  #kinds = new Uint8Array(0)
  /** As it is shown. */
  #shown = new Uint8Array(0)
  /** What is faint, though nothing hides it any more. */
  #faint = new Uint8Array(0)
  /** The program whose scene wants it hidden, and that whose scene hides it. */
  #wishers = new Int32Array(0)
  #hiders = new Int32Array(0)
  /** This frame has to let it go: its program may not hide anything there. */
  #mustGo = new Uint8Array(0)
  #hasShown = false
  /** The light of their own text. */
  #glows = new Float32Array(0)
  #levels = new Float32Array(0)
  #lit = new Float32Array(0)
  #dimmed = new Float32Array(0)
  #isUsed = false
  #areas: readonly CellArea[] = NOTHING
  #veils: readonly CellArea[] = NOTHING
  readonly #terminal = new TerminalLight()
  readonly #light: CellLight = { ink: 0, paper: 0, cover: 0 }

  /** Nothing is hidden, and nothing is faint. */
  get isEmpty(): boolean {
    return !this.#hasShown
  }

  /** What nothing of the terminal is seen through: no pictures and no cursor either. */
  get areas(): readonly CellArea[] {
    return this.#areas
  }

  /** Where pictures have to be faint. */
  get veils(): readonly CellArea[] {
    return this.#veils
  }

  /** Nothing has been hidden yet. */
  forget(): void {
    this.#shown.fill(0)
    this.#faint.fill(0)
    this.#hasShown = false
    this.#areas = NOTHING
    this.#veils = NOTHING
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
      this.#faint = new Uint8Array(count)
      this.#wishers = new Int32Array(count)
      this.#hiders = new Int32Array(count)
      this.#mustGo = new Uint8Array(count)
      this.#hasShown = false
      this.#areas = NOTHING
      this.#veils = NOTHING
      this.#glows = new Float32Array(count)
      this.#levels = new Float32Array(count)
      this.#lit = new Float32Array(count)
      this.#dimmed = new Float32Array(count)
      this.#isUsed = false
    }
    if (!this.#isUsed) return
    for (const cells of [this.#kinds, this.#glows, this.#lit, this.#dimmed]) cells.fill(0)
    this.#isUsed = false
  }

  /** The cells of an opaque scene. `owner`: its program. */
  hide({ left, top, right, bottom }: CellArea, owner: number): void {
    for (let row = top; row < bottom; row += 1) {
      const [first, end] = [row * this.#cols + left, row * this.#cols + right]
      this.#kinds.fill(OPAQUE, first, end)
      this.#wishers.fill(owner, first, end)
    }
    this.#isUsed = true
  }

  /** A text, as far as it lies in these cells. */
  write({ col, row, glows }: GlowingRun, { left, top, right, bottom }: CellArea, owner: number): void {
    if (row < top || row >= bottom) return
    for (let at = Math.max(col, left); at < Math.min(col + glows.length, right); at += 1) {
      const cell = row * this.#cols + at
      const { glow, level, lit, dimmed } = glows[at - col] ?? { glow: 0, level: 1, lit: 0, dimmed: 0 }
      if (this.#kinds[cell] === 0) {
        this.#kinds[cell] = TEXT
        this.#wishers[cell] = owner
      }
      this.#glows[cell] = glow
      this.#levels[cell] = level
      this.#lit[cell] = lit
      this.#dimmed[cell] = dimmed
    }
    this.#isUsed = true
  }

  /**
   * Tells the guard what this frame is meant to hide, and how bright the terminal is on this tube. `mayStay`: whether a
   * program may still hide something there.
   */
  weigh(guard: FlashGuard, under: CellGrid, phosphor: PhosphorId, mayStay: (owner: number, col: number, row: number) => boolean): void {
    if (this.#isUsed || this.#hasShown) this.#weighHidden(guard, under, mayStay)
    this.#terminal.begin(phosphor)
    for (let cell = 0; cell < this.#kinds.length; cell += 1) {
      if (!guard.isTouched(cell)) continue
      const isHidden = this.#kinds[cell] !== 0
      const wasHidden = this.#shown[cell] !== 0 || this.#faint[cell] !== 0
      if (isHidden && wasHidden) continue
      this.#terminal.read(under, this.#cellOf(under, cell), this.#light)
      guard.addTerminal(cell, this.#area, this.#light, isHidden, wasHidden)
    }
  }

  #weighHidden(guard: FlashGuard, under: CellGrid, mayStay: (owner: number, col: number, row: number) => boolean): void {
    for (let cell = 0; cell < this.#kinds.length; cell += 1) {
      const kind = this.#kinds[cell] ?? 0
      const before = this.#shown[cell] ?? 0
      const faint = this.#faint[cell] ?? 0
      if (kind === 0 && before === 0 && faint === 0) continue
      const mustGo = kind < before && !mayStay(this.#hiders[cell] ?? 0, cell % this.#cols, Math.floor(cell / this.#cols))
      this.#mustGo[cell] = mustGo ? 1 : 0
      const [is, was] = [howOf(kind), howOf(before, faint)]
      guard.addHidden(cell, this.#area, is, was)
      if (is.hidden) guard.addCell(cell, this.#area, this.#glows[cell] ?? 0, this.#lit[cell] ?? 0, this.#dimmed[cell] ?? 0, this.#levels[cell] ?? 1)
      // So much of it can be seen even where it has to wait for its light.
      else if (mustGo || before === 0) guard.addCell(cell, this.#area, 0, 0, faintGlowOf(under, this.#cellOf(under, cell)))
    }
  }

  /** The guard has judged. True when other cells are hidden or faint than before. */
  settle(guard: FlashGuard): boolean {
    if (!this.#isUsed && !this.#hasShown) return false
    let [isChanged, areChanged, veilsChanged] = [false, false, false]
    this.#hasShown = false
    for (let cell = 0; cell < this.#kinds.length; cell += 1) {
      const [kind = 0, before = 0, faint = 0] = [this.#kinds[cell], this.#shown[cell], this.#faint[cell]]
      if (kind === 0 && before === 0 && faint === 0) continue
      const isHeld = guard.isHeld(cell)
      const isKept = kind < before && isHeld && this.#mustGo[cell] === 0
      const next = isKept ? before : kind
      if (!isKept) this.#hiders[cell] = this.#wishers[cell] ?? 0
      const [is, was] = [howOf(next), howOf(before, faint)]
      const nextFaint = isHeld ? (was.hidden && !is.hidden ? FAINT_TEXT : 0) | (was.opaque && !is.opaque ? FAINT_PICTURES : 0) : 0
      this.#hasShown ||= next !== 0 || nextFaint !== 0
      isChanged ||= (next === 0) !== (before === 0) || nextFaint !== faint
      areChanged ||= next !== before && (next === OPAQUE || before === OPAQUE)
      veilsChanged ||= ((nextFaint ^ faint) & FAINT_PICTURES) !== 0
      this.#shown[cell] = next
      this.#faint[cell] = nextFaint
    }
    if (areChanged) this.#areas = this.#outline((cell) => this.#shown[cell] === OPAQUE)
    if (veilsChanged) this.#veils = this.#outline((cell) => ((this.#faint[cell] ?? 0) & FAINT_PICTURES) !== 0)
    return isChanged
  }

  /** Takes the text away that is hidden, and the light of what is faint. */
  blank(grid: CellGrid): void {
    const cols = Math.min(this.#cols, grid.cols)
    for (let row = 0; row < Math.min(this.#rows, grid.rows); row += 1) {
      this.#eachStretch(row, (cell) => this.#shown[cell] !== 0, (left, right) => { if (left < cols) blank(grid, { left, top: row, right: Math.min(right, cols), bottom: row + 1 }) })
      for (let col = 0; col < cols; col += 1) if (((this.#faint[row * this.#cols + col] ?? 0) & FAINT_TEXT) !== 0) makeFaint(grid, row * grid.cols + col)
    }
  }

  #cellOf({ cols }: CellGrid, cell: number): number {
    const col = cell % this.#cols
    return col < cols ? Math.floor(cell / this.#cols) * cols + col : -1
  }

  #eachStretch(row: number, isIn: (cell: number) => boolean, visit: (left: number, right: number) => void): void {
    let left = -1
    for (let col = 0; col <= this.#cols; col += 1) {
      const belongs = col < this.#cols && isIn(row * this.#cols + col)
      if (belongs && left < 0) left = col
      if (belongs || left < 0) continue
      visit(left, col)
      left = -1
    }
  }

  /** These cells as rectangles. */
  #outline(isIn: (cell: number) => boolean): readonly CellArea[] {
    const areas: CellArea[] = []
    /** Those that reach the row above, by their columns. */
    let open = new Map<string, CellArea>()
    for (let row = 0; row < this.#rows; row += 1) {
      const next = new Map<string, CellArea>()
      this.#eachStretch(row, isIn, (left, right) => {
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
