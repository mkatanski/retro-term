import type { IBufferCell, IDisposable } from '@xterm/headless'
import type { ScreenImage } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import type { TerminalEngine } from '../terminal'
import type { ImageStore } from './image-store'
import { narrowed } from './picture-frame'
import { Placement, type Piece, type PlaceRequest } from './placement'
import { Reveal } from './reveal'
import type { RoomMaker, RoomSpot } from './room'
import { createRowBudget } from './row-budget'
import { UpdateWatch } from './update-watch'

export interface PlacementsOptions {
  readonly engine: TerminalEngine
  readonly store: ImageStore
  readonly room: RoomMaker
  readonly now: () => number
  readonly changed: () => void
}

/** Pictures kept per channel, the oldest go first. */
const MAX_PLACEMENTS = 256
/** A picture that takes the place of another one within this many seconds is the next frame of a film. */
const FILM_PAUSE = 1

const NONE: readonly ScreenImage[] = []

/** How the pictures were last asked for. */
interface View {
  readonly metrics: GridMetrics
  readonly instantly: boolean
}

const isSame = (a: ScreenImage, b: ScreenImage | undefined): boolean =>
  a.id === b?.id && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.revealed === b.revealed

const isSameList = (a: readonly ScreenImage[], b: readonly ScreenImage[]): boolean =>
  a.length === b.length && a.every((image, index) => isSame(image, b[index]))

const isSameGrid = (a: GridMetrics, b: GridMetrics | null): boolean =>
  a.cols === b?.cols && a.rows === b.rows && a.cellWidth === b.cellWidth && a.cellHeight === b.cellHeight
  && a.originX === b.originX && a.originY === b.originY

/** The pictures of one terminal: where they are, what is left of them and how much the beam has drawn. */
export class Placements {
  private readonly options: PlacementsOptions
  private readonly handlers: IDisposable[]
  private readonly workCell: IBufferCell
  private all: Placement[] = []
  /** Pictures on their way: the terminal has not got to their place yet. */
  private readonly expected = new Set<PlaceRequest>()
  /** Pictures that just went, in case a new one takes over from them. */
  private departed: Placement[] = []
  /** What stands where a new picture is not decoded yet. */
  private readonly standIns = new Map<Placement, Placement>()
  private number = 0
  private readonly budget = createRowBudget()
  private readonly updates: UpdateWatch
  /** Null once the pictures of that frame were saved from an update: once per frame is enough. */
  private view: View | null = null
  /** The grid `last` was made for. */
  private lastMetrics: GridMetrics | null = null
  private last: readonly ScreenImage[] = NONE
  private drawing: readonly Placement[] = []

  constructor(options: PlacementsOptions) {
    this.options = options
    const { engine } = options
    this.workCell = engine.buffer.active.getNullCell()
    this.updates = new UpdateWatch(engine.parser, options.now, () => {
      if (this.view !== null) this.look(options.now(), this.view)
      this.view = null
    })
    this.handlers = [
      engine.buffer.onBufferChange(() => { this.remove(({ isAlternate }) => isAlternate) }),
      engine.parser.registerCsiHandler({ final: 'J' }, ([part]) => {
        // Only what lies behind the text has to be told; other pictures go with their cells.
        if (part === 2) this.remove((placement) => placement.request.z < 0 && this.isOnActiveScreen(placement))
        return false
      }),
      engine.parser.registerEscHandler({ final: 'c' }, () => {
        this.remove(() => true)
        return false
      }),
    ]
  }

  /**
   * Text for the terminal that makes room for a picture at the cursor and puts it there. A few characters can ask for
   * room that takes thousands: a program that does nothing else gets none, or its output would take minutes (NFR-09).
   */
  place(request: PlaceRequest): string {
    const { frame, cursor, z, shrinks } = request
    const { room, now } = this.options
    if (!this.budget.spend(frame.rows, now())) {
      this.abandon(request)
      return ''
    }
    this.number += 1
    const { number } = this
    this.expected.add(request)
    return room.make({
      picture: number, cols: frame.cols, rows: frame.rows, cursor, tagged: z >= 0,
      keepRows: (cols) => (shrinks ? narrowed(frame, cols).rows : frame.rows),
      done: (spot) => {
        this.expected.delete(request)
        this.put(request, number, spot)
      },
    })
  }

  /** Returns what was removed. */
  remove(isMeant: (placement: Placement) => boolean): readonly Placement[] {
    const removed = this.all.filter(isMeant)
    if (removed.length === 0) return removed
    this.all = this.all.filter((placement) => !removed.includes(placement))
    for (const placement of removed) this.depart(placement)
    this.options.changed()
    return removed
  }

  has(isMeant: (placement: Placement) => boolean): boolean {
    return this.all.some(isMeant)
  }

  isOnActiveScreen({ isAlternate, line, spot }: Placement): boolean {
    const { type, baseY } = this.options.engine.buffer.active
    return isAlternate === (type === 'alternate') && line + spot.rows > baseY && line < baseY + this.options.engine.rows
  }

  /** The same array as before while nothing has changed. */
  visible(t: number, metrics: GridMetrics, instantly: boolean): readonly ScreenImage[] {
    this.view = { metrics, instantly }
    return this.updates.isUpdating(t) && isSameGrid(metrics, this.lastMetrics) ? this.last : this.look(t, this.view)
  }

  private look(t: number, { metrics, instantly }: View): readonly ScreenImage[] {
    this.lastMetrics = metrics
    this.forgetDeparted(t)
    if (this.all.length === 0) {
      this.last = NONE
      this.drawing = []
      return NONE
    }
    const buffer = this.options.engine.buffer.active
    const isAlternate = buffer.type === 'alternate'
    const images: ScreenImage[] = []
    const drawing: Placement[] = []
    for (const placement of [...this.all].sort((a, b) => a.request.z - b.request.z)) {
      if (placement.isAlternate !== isAlternate) continue
      const row = placement.isGone ? 0 : placement.line - buffer.viewportY
      if (row >= metrics.rows || row + placement.spot.rows <= 0) continue
      placement.check(buffer, this.workCell)
      if (placement.isGone) {
        this.drop(placement)
        continue
      }
      const top = placement.line - buffer.viewportY
      images.push(...this.draw(placement, top, t, metrics, instantly))
      drawing.push(placement)
    }
    this.drawing = drawing
    if (!isSameList(images, this.last)) this.last = images.length === 0 ? NONE : images
    return this.last
  }

  isAnimating(t: number): boolean {
    return this.drawing.some((placement) => placement.reveal.isRunning(t))
  }

  dispose(): void {
    for (const handler of [...this.handlers, this.updates]) handler.dispose()
    for (const placement of [...this.all, ...this.departed, ...this.standIns.values()]) placement.dispose()
    for (const request of this.expected) this.abandon(request)
    this.all = []
    this.departed = []
    this.standIns.clear()
    this.expected.clear()
  }

  /** A picture without a name belongs to nobody but the place it did not get. */
  private abandon({ name, image }: PlaceRequest): void {
    if (name === null) this.options.store.release(image)
  }

  private put(request: PlaceRequest, number: number, spot: RoomSpot): void {
    const { engine, store, now, changed } = this.options
    const placedAt = now()
    const isAlternate = engine.buffer.active.type === 'alternate'
    this.forgetDeparted(placedAt)
    const before = [...this.departed, ...this.all].findLast((placement) =>
      placement.isAlternate === isAlternate && placedAt - placement.placedAt < FILM_PAUSE && placement.line === spot.line
      && placement.spot.col === spot.col && placement.spot.cols === spot.cols && placement.spot.rows === spot.rows)
    const placement = new Placement({ engine, store, request, number, spot, placedAt, reveal: before?.reveal ?? new Reveal(), changed })
    if (request.z >= 0) this.clearUnder(spot, isAlternate)
    const { name } = request
    if (name !== null && name.placement !== 0) {
      this.remove(({ request: { name: other } }) => other?.image === name.image && other.placement === name.placement)
    }
    this.all.push(placement)
    if (before !== undefined) this.standIn(placement, before)
    for (const oldest of this.all.slice(0, Math.max(0, this.all.length - MAX_PLACEMENTS))) this.drop(oldest)
    changed()
  }

  private clearUnder(spot: RoomSpot, isAlternate: boolean): void {
    const buffer = this.options.engine.buffer.active
    for (const placement of this.all) {
      const { line, request, spot: other } = placement
      if (placement.isAlternate !== isAlternate || request.z < 0 || line >= spot.line + spot.rows || line + other.rows <= spot.line) continue
      placement.cover(spot)
      placement.check(buffer, this.workCell)
    }
    this.remove((placement) => placement.isGone)
  }

  /** The frame before stays in sight until the new one is decoded, so films do not flicker (NFR-08). */
  private standIn(placement: Placement, before: Placement): void {
    if (this.all.includes(before)) return
    const shown = before.pieces.length > 0 ? before : this.standIns.get(before)
    if (shown === undefined) return
    this.departed = this.departed.filter((other) => other !== shown && other !== before)
    if (shown !== before) {
      this.standIns.delete(before)
      before.dispose()
    }
    this.standIns.set(placement, shown)
  }

  private draw(placement: Placement, top: number, t: number, metrics: GridMetrics, instantly: boolean): ScreenImage[] {
    const { reveal, frame } = placement
    const shown = placement.pieces.length > 0 ? placement : this.standIns.get(placement)
    if (shown === undefined) return []
    if (shown === placement) this.dismissStandIn(placement)
    if (instantly) reveal.finish()
    const rowsInView = Math.min(metrics.rows, top + frame.rows) - Math.max(0, top)
    const drawn = reveal.at(t, rowsInView, -(top + frame.top) / frame.height) * frame.height
    return shown.pieces.flatMap((piece) => {
      const screenImage = this.screenImage(piece, placement, top, metrics, (frame.top + drawn - piece.top) / piece.height)
      return screenImage === null ? [] : [screenImage]
    })
  }

  private screenImage(piece: Piece, { spot }: Placement, top: number, metrics: GridMetrics, revealed: number): ScreenImage | null {
    const { cellWidth, cellHeight, originX, originY } = metrics
    const { image: { id, bitmap } } = piece
    return bitmap === null ? null : {
      id, source: bitmap,
      x: originX + (spot.col + piece.left) * cellWidth,
      y: originY + (top + piece.top) * cellHeight,
      width: piece.width * cellWidth,
      height: piece.height * cellHeight,
      // The last sums of a finished picture must not leave a glowing line because of rounding.
      revealed: revealed > 1 - 1e-9 ? 1 : Math.max(0, revealed),
    }
  }

  private drop(placement: Placement): void {
    this.all = this.all.filter((other) => other !== placement)
    this.depart(placement)
  }

  private depart(placement: Placement): void {
    this.departed.push(placement)
  }

  private dismissStandIn(placement: Placement): void {
    this.standIns.get(placement)?.dispose()
    this.standIns.delete(placement)
  }

  private forgetDeparted(t: number): void {
    const [recent, old] = [
      this.departed.filter((placement) => t - placement.placedAt < FILM_PAUSE && !placement.request.image.lost),
      this.departed.filter((placement) => t - placement.placedAt >= FILM_PAUSE || placement.request.image.lost),
    ]
    this.departed = recent
    for (const placement of old) {
      this.dismissStandIn(placement)
      placement.dispose()
    }
  }
}
