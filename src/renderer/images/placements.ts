import type { IBuffer, IBufferCell, IDisposable } from '@xterm/headless'
import type { GridMetrics } from '../contracts/render'
import type { TerminalEngine } from '../terminal'
import { Follower } from './follower'
import { LightRecord } from './light-record'
import { isNamed, type Anchor, type PictureRequest, type Placed, type PlacementName, type PlaceRequest } from './placed'
import { narrowed } from './picture-frame'
import { Placement } from './placement'
import { Reveal } from './reveal'
import type { RoomMaker, RoomSpot } from './room'
import { createRowBudget } from './row-budget'
import type { Aspect, Gallery, Sight } from './sight'
import { FILM_PAUSE, StandIns } from './stand-ins'

export interface PlacementsOptions {
  readonly engine: TerminalEngine
  readonly room: RoomMaker
  readonly now: () => number
  readonly changed: () => void
  /** Went because what it was placed relative to has gone. */
  readonly orphaned: (placed: Placed) => void
}

/** Pictures kept per channel, the oldest go first. */
const MAX_PLACEMENTS = 256

const aspectOf = ({ request: { image, source }, pieces }: Placed): Aspect => ({ image, source, pieces })

/** The pictures of one terminal that have a place among its lines. */
export class Placements implements Gallery {
  private readonly options: PlacementsOptions
  private readonly handlers: IDisposable[]
  private readonly workCell: IBufferCell
  private all: Placed[] = []
  /** Pictures on their way: the terminal has not got to their place yet. */
  private readonly expected = new Set<PlaceRequest>()
  private readonly standIns = new StandIns<Placed>()
  private number = 0
  private readonly budget = createRowBudget()

  constructor(options: PlacementsOptions) {
    this.options = options
    const { engine } = options
    this.workCell = engine.buffer.active.getNullCell()
    this.handlers = [
      engine.buffer.onBufferChange(() => { this.remove(({ isAlternate }) => isAlternate === true) }),
      engine.parser.registerCsiHandler({ final: 'J' }, ([part]) => {
        // Only what lies behind the text has to be told; other pictures go with their cells.
        if (part === 2) this.remove((placed) => placed.request.z < 0 && this.isOnActiveScreen(placed))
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
      abandon(request)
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

  /** Puts a picture where another one is, now, and lets it go with that one. */
  follow(request: PictureRequest, parent: Anchor, right: number, down: number): void {
    const placedAt = this.options.now()
    const before = this.namesake(request)
    // Its slow scan has been seen, and it may well be the next frame of a film.
    const { reveal, record } = before ?? { reveal: new Reveal(), record: new LightRecord() }
    const follower = new Follower({ request, parent, right, down, placedAt, reveal, record })
    this.succeed(follower)
    this.enter(follower, before)
  }

  /** Returns what was removed. What has followed it goes with it, and is not among that. */
  remove(isMeant: (placed: Placed) => boolean): readonly Placed[] {
    const removed = this.all.filter(isMeant)
    if (removed.length === 0) return removed
    this.all = this.all.filter((placed) => !removed.includes(placed))
    for (const placed of removed) this.standIns.depart(placed)
    this.removeOrphans((parent) => removed.some((placed) => placed === parent))
    this.options.changed()
    return removed
  }

  /** Lets everything go that has followed one of these. */
  removeOrphans(isGone: (parent: Anchor) => boolean): void {
    // Each may have followers of its own.
    for (const orphan of this.all.filter(({ parent }) => parent !== null && isGone(parent))) {
      if (!this.all.includes(orphan)) continue
      this.all = this.all.filter((placed) => placed !== orphan)
      this.standIns.depart(orphan)
      this.removeOrphans((parent) => parent === orphan)
      this.options.orphaned(orphan)
    }
  }

  /** What has followed `before` follows `now`, which stands under its name. */
  passOn(before: Anchor, now: Anchor): void {
    for (const other of this.all) if (other instanceof Follower && other.parent === before) other.follow(now)
  }

  /** Whether any picture has this name, or will as soon as the terminal gets there. */
  uses(image: number): boolean {
    return this.all.some(({ request: { name } }) => name?.image === image) || [...this.expected].some(({ name }) => name?.image === image)
  }

  /** The newest one of that name; `placement` 0 stands for any. */
  find({ image, placement }: PlacementName): Placed | undefined {
    return this.all.findLast((placed) => isNamed(placed, { image, placement }) || (placement === 0 && placed.request.name?.image === image))
  }

  /** The one that would have to go for it. */
  namesake({ name }: PictureRequest): Placed | undefined {
    return name === null || name.placement === 0 ? undefined : this.all.find((placed) => isNamed(placed, name))
  }

  isOnActiveScreen({ isAlternate, place, rows }: Placed): boolean {
    const { type, baseY } = this.options.engine.buffer.active
    return place !== null && isAlternate !== (type !== 'alternate') && place.line + rows > baseY && place.line < baseY + this.options.engine.rows
  }

  sights(t: number, metrics: GridMetrics): readonly Sight[] {
    this.standIns.recent(t)
    if (this.all.length === 0) return []
    const buffer = this.options.engine.buffer.active
    for (const placed of this.all) if (this.rowInView(placed, buffer, metrics) !== null) this.check(placed, buffer)
    this.removeGone()
    return this.all.flatMap((placed) => this.sight(placed, buffer, metrics) ?? [])
  }

  dispose(): void {
    for (const handler of this.handlers) handler.dispose()
    for (const placed of this.all) placed.dispose()
    this.standIns.dispose()
    for (const request of this.expected) abandon(request)
    this.all = []
    this.expected.clear()
  }

  /** Row of the screen on which it begins; null when nothing of it is on the screen. */
  private rowInView({ isAlternate, place, rows }: Placed, { type, viewportY }: IBuffer, metrics: GridMetrics): number | null {
    if (place === null || isAlternate === (type !== 'alternate')) return null
    const row = place.line - viewportY
    return row >= metrics.rows || row + rows <= 0 ? null : row
  }

  private sight(placed: Placed, buffer: IBuffer, metrics: GridMetrics): Sight | null {
    const row = this.rowInView(placed, buffer, metrics)
    if (row === null || placed.place === null) return null
    const { frame } = placed
    const standIn = this.standIns.of(placed)
    return {
      exhibit: placed, col: placed.place.col, row,
      rowsInView: Math.min(metrics.rows, row + frame.rows) - Math.max(0, row),
      hidden: -(row + frame.top) / frame.height,
      own: aspectOf(placed),
      standIn: standIn === undefined ? null : aspectOf(standIn),
      takeOver: () => { this.standIns.dismiss(placed) },
    }
  }

  private put(request: PlaceRequest, number: number, spot: RoomSpot): void {
    const { engine, now } = this.options
    const placedAt = now()
    const isAlternate = engine.buffer.active.type === 'alternate'
    const before = [...this.standIns.recent(placedAt), ...this.all].findLast((placed) =>
      placed.parent === null && placed.isAlternate === isAlternate && placedAt - placed.placedAt < FILM_PAUSE
      && placed.place?.line === spot.line && placed.place.col === spot.col && placed.cols === spot.cols && placed.rows === spot.rows)
    const { reveal, record } = before ?? { reveal: new Reveal(), record: new LightRecord() }
    const placement = new Placement({ engine, request, number, spot, placedAt, reveal, record })
    this.succeed(placement)
    if (request.z >= 0) {
      // Whole, or it could not stand in for the new one.
      this.remove((other) => other === before && other.request.z >= 0)
      this.clearUnder(spot, isAlternate)
    }
    this.enter(placement, before)
  }

  /** The one that has had the name goes, as it stands for one place only. Those that follow it go on with the new one. */
  private succeed(placed: Placed): void {
    const replaced = this.namesake(placed.request)
    if (replaced === undefined) return
    this.passOn(replaced, placed)
    this.remove((other) => other === replaced)
  }

  private enter(placed: Placed, before: Placed | undefined): void {
    this.all.push(placed)
    if (before !== undefined) this.standIns.takeOver(placed, before)
    if (this.all.length > MAX_PLACEMENTS) {
      // Others would go with one that they follow.
      const followed = new Set(this.all.map(({ parent }) => parent))
      const surplus = this.all.find((other) => !followed.has(other))
      this.remove((other) => other === surplus)
    }
    this.options.changed()
  }

  private clearUnder(spot: RoomSpot, isAlternate: boolean): void {
    const buffer = this.options.engine.buffer.active
    for (const placed of this.all) {
      const { place, request, rows } = placed
      if (place === null || placed.isAlternate !== isAlternate || request.z < 0 || place.line >= spot.line + spot.rows || place.line + rows <= spot.line) continue
      placed.cover(spot)
      this.check(placed, buffer)
    }
    this.removeGone()
  }

  private check(placed: Placed, buffer: IBuffer): void {
    placed.check(buffer, this.workCell, (line) => this.all.some((other) => {
      const { place, parent, isAlternate, rows } = other
      return other !== placed && parent === null && isAlternate === placed.isAlternate
        && place !== null && place.col === placed.place?.col && line >= place.line && line < place.line + rows
    }))
  }

  private removeGone(): void {
    for (const placed of this.remove(({ isGone }) => isGone)) if (placed.parent !== null) this.options.orphaned(placed)
  }
}

/** A picture without a name belongs to nobody but the place it did not get. */
function abandon({ name, image }: PlaceRequest): void {
  if (name === null) image.release()
}
