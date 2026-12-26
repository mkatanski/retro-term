import type { IBuffer, IBufferCell, IMarker } from '@xterm/headless'
import type { TerminalEngine } from '../terminal'
import type { LightRecord } from './light-record'
import type { Area, Piece, Place, Placed, PlaceRequest } from './placed'
import { narrowed, type PictureFrame } from './picture-frame'
import type { Reveal } from './reveal'
import type { RoomSpot } from './room'
import { isUntouched, tellsPictures } from './row-tags'

interface Run {
  readonly from: number
  /** The first row that does not belong to it. */
  readonly to: number
}

export interface PlacementOptions {
  readonly engine: TerminalEngine
  readonly request: PlaceRequest
  /** The number in the tags. */
  readonly number: number
  readonly spot: RoomSpot
  readonly placedAt: number
  readonly reveal: Reveal
  readonly record: LightRecord
}

/** More holes than this only come from a program that means no good. */
const MAX_RUNS = 16

/** One picture on the lines of a buffer. */
export class Placement implements Placed {
  readonly request: PlaceRequest
  readonly frame: PictureFrame
  readonly cols: number
  readonly rows: number
  readonly placedAt: number
  readonly reveal: Reveal
  readonly record: LightRecord
  readonly isAlternate: boolean
  readonly parent = null
  private readonly spot: RoomSpot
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
  /** Null when the rows have changed since. */
  private cut: readonly Piece[] | null = null

  constructor(options: PlacementOptions) {
    const { engine, request, spot, placedAt, reveal, record } = options
    this.options = options
    this.request = request
    this.spot = spot
    this.cols = spot.cols
    this.rows = spot.rows
    this.placedAt = placedAt
    this.reveal = reveal
    this.record = record
    this.lastLine = spot.line
    this.frame = request.shrinks && spot.cols < request.frame.cols ? narrowed(request.frame, spot.cols) : request.frame
    this.alive = Array.from({ length: spot.rows }, () => true)
    this.aliveRows = spot.rows
    if (request.name !== null) request.image.retain()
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

  get place(): Place {
    return { line: this.line, col: this.spot.col }
  }

  /** Line of the first row; negative when it has left the scrollback. */
  private get line(): number {
    const { top, bottom, spot } = this
    if (top?.isDisposed === false) this.lastLine = top.line
    else if (bottom?.isDisposed === false) this.lastLine = bottom.line - spot.rows + 1
    return this.lastLine + this.shift
  }

  get pieces(): readonly Piece[] {
    if (this.request.image.bitmap === null) return []
    this.cut ??= this.runs().flatMap((run) => this.piece(run) ?? [])
    return this.cut
  }

  check(buffer: IBuffer, cell: IBufferCell, isTaken: (line: number) => boolean): void {
    if (this.request.z < 0 || this.isGone) return
    const intact = this.countRows(buffer, cell, this.line)
    if (intact === this.aliveRows) return
    this.shift += this.findShift(buffer, cell, intact, isTaken)
    this.alive.forEach((alive, row) => {
      if (alive && !this.isRowIntact(buffer, cell, this.line, row)) this.alive[row] = false
    })
    this.countAlive()
  }

  cover(area: Area): void {
    if (this.spot.col < area.col || this.spot.col >= area.col + area.cols) return
    const from = Math.max(0, area.line - this.line)
    const to = Math.min(this.alive.length, area.line + area.rows - this.line)
    for (let row = from; row < to; row += 1) this.alive[row] = false
    this.countAlive()
  }

  dispose(): void {
    this.request.image.release()
    this.top?.dispose()
    this.bottom?.dispose()
  }

  private countAlive(): void {
    this.aliveRows = this.alive.filter(Boolean).length
    this.cut = null
  }

  private countRows(buffer: IBuffer, cell: IBufferCell, line: number): number {
    let count = 0
    this.alive.forEach((alive, row) => {
      if (alive && this.isRowIntact(buffer, cell, line, row)) count += 1
    })
    return count
  }

  /** The tags tell where the rows went. The place with most of them wins, the nearest one among equals. */
  private findShift(buffer: IBuffer, cell: IBufferCell, intact: number, isTaken: (line: number) => boolean): number {
    // The rows of a small picture may be those of any other one, unless there is none.
    const isSmall = !tellsPictures(this.spot.cols)
    if (isSmall && intact > 0) return 0
    let best = 0
    let most = intact
    for (let distance = 1; distance < this.options.engine.rows; distance += 1) {
      for (const shift of [-distance, distance]) {
        const count = this.countRows(buffer, cell, this.line + shift)
        if (count <= most || (isSmall && this.alive.some((alive, row) => alive && isTaken(this.line + shift + row)))) continue
        best = shift
        most = count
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

  private piece({ from, to }: Run): Piece | null {
    const { frame, spot } = this
    // Rows of the picture that lie above a row of cells.
    const above = (row: number): number => Math.min(frame.height, Math.max(0, row - frame.top))
    // Nothing hides below the last row, unless the picture was cut off at the bottom of the screen.
    const isLast = to === spot.rows && spot.rows >= frame.rows
    const first = from === 0 ? 0 : above(from)
    const height = (isLast ? frame.height : above(to)) - first
    if (height <= 0) return null
    return {
      share: { x: 0, y: first / frame.height, width: 1, height: height / frame.height },
      left: frame.left, top: frame.top + first, width: frame.width, height,
    }
  }
}
