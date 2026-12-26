import type { GridMetrics } from '../contracts/render'
import { crowdOf, tilesOf, type Tiles } from '../scene/tiles'
import type { LightGrid, LightRecord } from './light-record'

/** See EffectsDirector.mayChange. */
export type MayChange = (t: number, since?: number) => boolean

/** Where cells of a picture lie on the screen, CSS px. */
export interface CellRect {
  readonly col: number
  readonly row: number
  readonly cols: number
  readonly rows: number
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** A picture that is to take the place of another one. */
export interface Change {
  readonly record: LightRecord
  readonly cols: number
  readonly rows: number
  /** Their light in so many cells. Costs something, so it is asked for only where it matters. */
  readonly shown: () => LightGrid
  readonly next: () => LightGrid
  readonly pieces: readonly CellRect[]
}

/** What lights up within so many seconds does so at once. What flashes more than three times a second falls into that. */
const AT_ONCE = 0.1
/** What lights up so soon after the first of it belongs to the same flash. */
const SPREAD = 0.3
/** Seconds between two rises of a cell: a little more than a third, and what blinks twice a second has time to spare. */
const GAP = 0.45
const NEVER = Number.NEGATIVE_INFINITY

/** What lights up of each tile, CSS px². */
interface Rises {
  readonly t: number
  readonly all: Float32Array
  /** Those of cells that have lit up only a moment before: they flicker, while what is new there may just have moved. */
  readonly again: Float32Array
}

/**
 * Holds back the pictures of a film that would flash (NFR-08). Films of every kind have to play, so this counts as WCAG
 * 2.3.1 does: when a quarter of any field of view gets brighter by a tenth at once, that is a flash, and needs a place in
 * the budget that everything shares. What is held back is asked for again, so the last picture always comes.
 */
export class FrameGuard {
  private readonly mayChange: MayChange
  private metrics: GridMetrics | null = null
  private tiles: Tiles | null = null
  /** All that may change is large enough to light up a quarter of a field. Most pictures among text are not. */
  private isMuch = false
  /** What has lit up lately without a place in the budget. */
  private free: Rises[] = []
  /** The flash that is under way: when it began, and when it was last seen to go on. */
  private flash = { from: NEVER, to: NEVER }

  constructor(mayChange: MayChange) {
    this.mayChange = mayChange
  }

  /** A new frame of the screen. `pieces`: all pictures on it that may change. */
  begin(t: number, metrics: GridMetrics, pieces: readonly CellRect[]): void {
    if (this.tiles === null || !isAlike(metrics, this.metrics)) {
      this.metrics = { ...metrics }
      this.tiles = tilesOf(metrics)
      this.free = []
    }
    const { tiles } = this
    this.free = this.free.filter((one) => t - one.t < GAP)
    const areas = new Float32Array(tiles.areas.length)
    for (const { x, y, width, height } of pieces) add(tiles, areas, { x, y, width, height, col: 0, row: 0, cols: 1, rows: 1 }, 0, 0)
    this.isMuch = isCrowd(tiles, [areas])
  }

  /** Whether these may all change now. They are taken to have done so then. */
  may(t: number, changes: readonly Change[]): boolean {
    const { tiles, isMuch } = this
    if (tiles === null || !isMuch) {
      for (const { record } of changes) record.forget()
      return true
    }
    const seen = changes.filter(({ pieces }) => pieces.some((piece) => isOn(tiles, piece)))
    const rises: Rises = { t, all: new Float32Array(tiles.areas.length), again: new Float32Array(tiles.areas.length) }
    for (const change of seen) {
      if (change.record.isNewTo(change)) change.record.begin(change.shown())
      this.addRises(tiles, change, rises)
    }
    const flickers = [...this.free, rises].map(({ again }) => again)
    const atOnce = [...this.free.filter((one) => t - one.t < AT_ONCE), rises].map(({ all }) => all)
    if (isCrowd(tiles, flickers)) return false
    const isFlash = isCrowd(tiles, atOnce)
    if (isFlash && !this.hasPlace(t)) return false
    // What has got a place does not count again.
    this.free.push(isFlash ? { ...rises, all: rises.all.map(() => 0) } : rises)
    for (const { record, next } of seen) record.follow(next(), t)
    return true
  }

  private addRises(tiles: Tiles, { record, next, cols, pieces }: Change, { t, all, again }: Rises): void {
    const rises = record.rises(next())
    for (const piece of pieces) {
      for (const { cell, before } of rises) {
        const [col, row] = [(cell % cols) - piece.col, Math.floor(cell / cols) - piece.row]
        if (col < 0 || row < 0 || col >= piece.cols || row >= piece.rows) continue
        add(tiles, all, piece, col, row)
        if (t - before < GAP) add(tiles, again, piece, col, row)
      }
    }
  }

  private hasPlace(t: number): boolean {
    const goesOn = t - this.flash.from <= SPREAD && this.mayChange(t, this.flash.to)
    if (!goesOn && !this.mayChange(t)) return false
    this.flash = { from: goesOn ? this.flash.from : t, to: t }
    return true
  }
}

const isAlike = (a: GridMetrics, b: GridMetrics | null): boolean =>
  a.cols === b?.cols && a.rows === b.rows && a.cellWidth === b.cellWidth && a.cellHeight === b.cellHeight && a.originX === b.originX && a.originY === b.originY

const isOn = ({ cols, rows, left, top, width, height }: Tiles, piece: CellRect): boolean =>
  piece.x < left + cols * width && piece.y < top + rows * height && piece.x + piece.width > left && piece.y + piece.height > top

/** Whether all of this takes a quarter of any field of view. Pictures on top of each other do not light up more than there is. */
const isCrowd = (tiles: Tiles, weights: readonly Float32Array[]): boolean =>
  crowdOf(tiles, tiles.areas.map((area, tile) => Math.min(area, weights.reduce((sum, one) => sum + (one[tile] ?? 0), 0)))) !== null

/** Lays a cell of a picture over the tiles that it covers. */
function add(tiles: Tiles, sums: Float32Array, piece: CellRect, col: number, row: number): void {
  const { cols, rows, left, top, width: wide, height: tall } = tiles
  const [width, height] = [piece.width / piece.cols, piece.height / piece.rows]
  const [x, y] = [piece.x + col * width - left, piece.y + row * height - top]
  const [firstCol, lastCol] = [Math.max(0, Math.floor(x / wide)), Math.min(cols - 1, Math.ceil((x + width) / wide) - 1)]
  const [firstRow, lastRow] = [Math.max(0, Math.floor(y / tall)), Math.min(rows - 1, Math.ceil((y + height) / tall) - 1)]
  for (let at = firstRow; at <= lastRow; at += 1) {
    const high = Math.min(y + height, (at + 1) * tall) - Math.max(y, at * tall)
    for (let on = firstCol; on <= lastCol; on += 1) {
      const tile = at * cols + on
      sums[tile] = (sums[tile] ?? 0) + high * (Math.min(x + width, (on + 1) * wide) - Math.max(x, on * wide))
    }
  }
}
