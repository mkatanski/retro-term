import type { IBuffer, IBufferCell, IMarker } from '@xterm/headless'
import type { TerminalEngine } from '../terminal'
import type { ImageStore, PixelRect, StoredImage } from './image-store'
import { narrowed, type PictureFrame } from './picture-frame'
import type { Reveal } from './reveal'
import type { CursorRule, RoomSpot } from './room'
import { isUntouched } from './row-tags'

export interface PlaceRequest {
  readonly image: StoredImage
  /** The part of the image to show; null for all of it. */
  readonly source: PixelRect | null
  readonly frame: PictureFrame
  readonly cursor: CursorRule
  /** Where the picture is wider than the rest of the line: made smaller, or cut off. */
  readonly shrinks: boolean
  /** Below 0 it lies behind the text and goes only when it is deleted or the screen is cleared. */
  readonly z: number
  /** What the program calls it; null for a picture that nothing but this placement uses. */
  readonly name: { readonly image: number; readonly placement: number } | null
}

/** A run of rows of a picture. Positions in cells from the corner of the picture's first cell. */
export interface Piece {
  readonly image: StoredImage
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

interface Run {
  readonly from: number
  /** The first row that does not belong to it. */
  readonly to: number
}

export interface PlacementOptions {
  readonly engine: TerminalEngine
  readonly store: ImageStore
  readonly request: PlaceRequest
  /** The number in the tags. */
  readonly number: number
  readonly spot: RoomSpot
  readonly placedAt: number
  readonly reveal: Reveal
  readonly changed: () => void
}

/** More holes than this only come from a program that means no good. */
const MAX_RUNS = 16

/** One picture on the lines of a buffer. */
export class Placement {
  readonly request: PlaceRequest
  readonly spot: RoomSpot
  readonly frame: PictureFrame
  readonly placedAt: number
  readonly reveal: Reveal
  readonly isAlternate: boolean
  private readonly options: PlacementOptions
  /** They follow their lines through scrolling, insertions and rewrapping. The alternate buffer has none. */
  private readonly top: IMarker | undefined
  private readonly bottom: IMarker | undefined
  /** Where the markers last were, for a film whose frames are erased one by one. */
  private lastLine: number
  /** Lines the picture moved without its markers, as rows in a scroll region do. */
  private shift = 0
  private readonly alive: boolean[]
  private aliveRows: number
  private readonly cuts = new Map<string, StoredImage>()
  private shown: readonly Piece[] = []

  constructor(options: PlacementOptions) {
    const { engine, store, request, spot, placedAt, reveal } = options
    this.options = options
    this.request = request
    this.spot = spot
    this.placedAt = placedAt
    this.reveal = reveal
    this.lastLine = spot.line
    this.frame = request.shrinks && spot.cols < request.frame.cols ? narrowed(request.frame, spot.cols) : request.frame
    this.alive = Array.from({ length: spot.rows }, () => true)
    this.aliveRows = spot.rows
    if (request.name !== null) store.retain(request.image)
    const { type, baseY, cursorY } = engine.buffer.active
    this.isAlternate = type === 'alternate'
    if (this.isAlternate) return
    const cursorLine = baseY + cursorY
    const last = spot.line + spot.rows - 1
    this.top = spot.line >= 0 ? engine.registerMarker(spot.line - cursorLine) : undefined
    this.bottom = engine.registerMarker(last - cursorLine)
  }

  get isGone(): boolean {
    const { top, bottom } = this
    const linesAreGone = !this.isAlternate && (top?.isDisposed ?? true) && (bottom?.isDisposed ?? true)
    return this.aliveRows === 0 || this.request.image.lost || linesAreGone
  }

  /** Line of the first row, counted from the top of the scrollback; negative when it has left it. */
  get line(): number {
    const { top, bottom, spot } = this
    if (top?.isDisposed === false) this.lastLine = top.line
    else if (bottom?.isDisposed === false) this.lastLine = bottom.line - spot.rows + 1
    return this.lastLine + this.shift
  }

  /** The pieces that can be shown now. While a new one is being cut, the previous ones stay. */
  get pieces(): readonly Piece[] {
    return this.shown
  }

  /** Looks at the cells under the picture: rows that were erased or overwritten are gone for good. */
  check(buffer: IBuffer, cell: IBufferCell): void {
    if (this.request.z >= 0 && !this.isGone) {
      const intact = this.countRows(buffer, cell, this.line)
      if (intact < this.aliveRows) {
        this.shift += this.findShift(buffer, cell, intact)
        this.alive.forEach((alive, row) => {
          if (alive && !this.isRowIntact(buffer, cell, this.line, row)) this.alive[row] = false
        })
        this.aliveRows = this.alive.filter(Boolean).length
      }
    }
    if (!this.isGone) this.cut()
  }

  /** Rows whose first cell lies in the given area belong to another picture now. */
  cover(area: Pick<RoomSpot, 'line' | 'col' | 'rows' | 'cols'>): void {
    if (this.spot.col < area.col || this.spot.col >= area.col + area.cols) return
    const from = Math.max(0, area.line - this.line)
    const to = Math.min(this.alive.length, area.line + area.rows - this.line)
    for (let row = from; row < to; row += 1) this.alive[row] = false
    this.aliveRows = this.alive.filter(Boolean).length
  }

  dispose(): void {
    const { store, request } = this.options
    store.release(request.image)
    for (const cut of this.cuts.values()) store.release(cut)
    this.cuts.clear()
    this.top?.dispose()
    this.bottom?.dispose()
  }

  private countRows(buffer: IBuffer, cell: IBufferCell, line: number): number {
    let count = 0
    this.alive.forEach((alive, row) => {
      if (alive && this.isRowIntact(buffer, cell, line, row)) count += 1
    })
    return count
  }

  /** The tags tell where the rows went. The place with most of them wins, the nearest one among equals. */
  private findShift(buffer: IBuffer, cell: IBufferCell, intact: number): number {
    let best = 0
    let most = intact
    for (let distance = 1; distance < this.options.engine.rows; distance += 1) {
      for (const shift of [-distance, distance]) {
        const count = this.countRows(buffer, cell, this.line + shift)
        if (count > most) [best, most] = [shift, count]
      }
    }
    return best
  }

  private isRowIntact(buffer: IBuffer, cell: IBufferCell, top: number, row: number): boolean {
    const { spot, request, options: { engine, number } } = this
    const line = top + row < 0 ? undefined : buffer.getLine(top + row)
    if (line === undefined) return false
    const tag = {
      picture: number, row: spot.firstRow + row, cols: spot.cols, clipped: spot.cols < request.frame.cols,
      closed: request.cursor === 'right' && row === spot.rows - 1,
    }
    const cols = Math.min(spot.cols, engine.cols - spot.col)
    for (let col = 0; col < cols; col += 1) {
      const loaded = line.getCell(spot.col + col, cell)
      if (loaded === undefined || !isUntouched(loaded, col, tag)) return false
    }
    return true
  }

  private runs(): Run[] {
    const runs: Run[] = []
    this.alive.forEach((alive, row) => {
      const last = runs.at(-1)
      if (!alive) return
      if (last?.to === row) runs[runs.length - 1] = { from: last.from, to: row + 1 }
      else runs.push({ from: row, to: row + 1 })
    })
    return runs.slice(0, MAX_RUNS)
  }

  /** Brings the pieces in line with the rows that are left. */
  private cut(): void {
    if (this.request.image.bitmap === null) return
    const pieces: Piece[] = []
    const used = new Set<string>()
    for (const run of this.runs()) {
      const piece = this.piece(run, used)
      if (piece !== null) pieces.push(piece)
    }
    if (pieces.some(({ image }) => image.bitmap === null && !image.lost)) return
    this.shown = pieces.filter(({ image }) => image.bitmap !== null)
    for (const [key, cut] of this.cuts) {
      if (used.has(key)) continue
      this.options.store.release(cut)
      this.cuts.delete(key)
    }
  }

  private piece({ from, to }: Run, used: Set<string>): Piece | null {
    const { frame, request: { image, source }, spot } = this
    const whole = source ?? { x: 0, y: 0, width: image.width, height: image.height }
    // The rows cover whole pixels, so that pieces next to each other neither overlap nor leave a gap.
    const pixelAt = (row: number): number => Math.min(whole.height, Math.max(0, Math.round(((row - frame.top) / frame.height) * whole.height)))
    // Nothing hides below the last row, unless the picture was cut off at the bottom of the screen.
    const isLast = to === spot.rows && spot.rows >= frame.rows
    const first = from === 0 ? 0 : pixelAt(from)
    const height = (isLast ? whole.height : pixelAt(to)) - first
    if (height <= 0) return null
    const place = {
      left: frame.left, top: frame.top + (first / whole.height) * frame.height, width: frame.width, height: (height / whole.height) * frame.height,
    }
    if (source === null && height === whole.height) return { image, ...place }
    const rect = { x: whole.x, y: whole.y + first, width: whole.width, height }
    const key = `${first} ${height}`
    used.add(key)
    const cut = this.cuts.get(key) ?? this.options.store.crop(image, rect, this.options.changed)
    this.cuts.set(key, cut)
    return { image: cut, ...place }
  }
}
