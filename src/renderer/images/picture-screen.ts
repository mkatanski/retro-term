import type { IParser } from '@xterm/headless'
import type { PicturePart, ScreenImage } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { Film } from './film'
import { FrameGuard, type CellRect, type Change, type MayChange } from './frame-guard'
import type { MeasureLight } from './frame-light'
import type { PixelRect, ShownImage } from './image-store'
import { LightBook } from './light-book'
import type { Piece } from './placed'
import type { Aspect, Gallery, Sight } from './sight'
import { UpdateWatch } from './update-watch'

export interface PictureScreenOptions {
  readonly parser: IParser
  readonly now: () => number
  /** What there is to see. Later ones may depend on where the pictures of earlier ones are. */
  readonly galleries: readonly Gallery[]
  readonly measure: MeasureLight
  readonly mayChange: MayChange
}

/** How the pictures are looked at. */
export interface PictureLook {
  /** They are there at once, without the slow scan. */
  readonly instantly: boolean
  /** Films show their first frame. */
  readonly still: boolean
  /** The tube has one phosphor. */
  readonly isMonochrome: boolean
}

interface View {
  readonly metrics: GridMetrics
  readonly look: PictureLook
}

const NEVER = Number.POSITIVE_INFINITY
/** How soon to ask again for a picture that would have been one flash too many. */
const RETRY = 1 / 30
/** CSS px of a cell for the measuring of light, and how many there may be. */
const LIGHT_CELL = 20
const MOST_CELLS = { cols: 96, rows: 64 }

const NONE: readonly ScreenImage[] = []

const isSamePart = (a: PicturePart | undefined, b: PicturePart | undefined): boolean =>
  a === b || (a !== undefined && a.x === b?.x && a.y === b.y && a.width === b.width && a.height === b.height)

const isSame = (a: ScreenImage, b: ScreenImage | undefined): boolean =>
  a.id === b?.id && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.revealed === b.revealed && isSamePart(a.part, b.part)

const isSameList = (a: readonly ScreenImage[], b: readonly ScreenImage[]): boolean =>
  a.length === b.length && a.every((image, index) => isSame(image, b[index]))

const isSameGrid = (a: GridMetrics, b: GridMetrics | null): boolean =>
  a.cols === b?.cols && a.rows === b.rows && a.cellWidth === b.cellWidth && a.cellHeight === b.cellHeight
  && a.originX === b.originX && a.originY === b.originY

/** Shares are quotients: the last sums of a whole must not leave a gap. */
const EXACT = 1e-9

/** What of the image a piece shows. Nothing for all of it. */
function partOf(image: ShownImage, source: PixelRect | null, { share }: Piece): { readonly part?: PicturePart } {
  const from = source ?? { x: 0, y: 0, width: image.width, height: image.height }
  const part = {
    x: (from.x + share.x * from.width) / image.width, y: (from.y + share.y * from.height) / image.height,
    width: (share.width * from.width) / image.width, height: (share.height * from.height) / image.height,
  }
  return part.width > 1 - EXACT && part.height > 1 - EXACT ? {} : { part }
}

/** The pictures as they are on the screen now: which frame of a film, and how much of it the beam has drawn. */
export class PictureScreen {
  private readonly options: PictureScreenOptions
  private readonly updates: UpdateWatch
  private readonly guard: FrameGuard
  private readonly light: LightBook
  /** Null once the pictures of that frame were saved from an update: once per frame is enough. */
  private view: View | null = null
  /** The grid `last` was made for. */
  private lastMetrics: GridMetrics | null = null
  private last: readonly ScreenImage[] = NONE
  private sights: readonly Sight[] = []
  /** When it will look different. */
  private next = NEVER

  constructor(options: PictureScreenOptions) {
    this.options = options
    this.guard = new FrameGuard(options.mayChange)
    this.light = new LightBook(options.measure)
    this.updates = new UpdateWatch(options.parser, options.now, () => {
      if (this.view !== null) this.look(options.now(), this.view)
      this.view = null
    })
  }

  /** The same array as before while nothing has changed. */
  visible(t: number, metrics: GridMetrics, look: PictureLook): readonly ScreenImage[] {
    this.view = { metrics, look }
    if (this.updates.isUpdating(t) && isSameGrid(metrics, this.lastMetrics)) this.next = NEVER
    else this.look(t, this.view)
    return this.last
  }

  isAnimating(t: number): boolean {
    return this.sights.some(({ exhibit }) => exhibit.reveal.isRunning(t))
  }

  /** When there will be another picture to see, for who has just looked; Infinity while everything stands still. */
  nextChange(): number {
    return this.next
  }

  dispose(): void {
    this.updates.dispose()
  }

  private look(t: number, { metrics, look }: View): void {
    this.lastMetrics = metrics
    this.next = NEVER
    this.sights = this.options.galleries.flatMap((gallery) => gallery.sights(t, metrics)).sort((a, b) => a.exhibit.request.z - b.exhibit.request.z)
    if (look.instantly) for (const { exhibit: { reveal } } of this.sights) reveal.finish()
    this.light.begin(look.isMonochrome)
    this.guard.begin(t, metrics, this.sights.flatMap((sight) => (mayTurn(sight) ? areasOf(sight, metrics) : [])))
    const shown = this.sights.map((sight) => ({ sight, aspect: this.aspect(t, sight, metrics) }))
    this.play(t, shown.filter(({ sight, aspect }) => aspect === sight.own).map(({ sight }) => sight), metrics, look.still)
    const images = shown.flatMap(({ sight, aspect }) => this.draw(t, sight, aspect, metrics))
    if (!isSameList(images, this.last)) this.last = images.length === 0 ? NONE : images
  }

  /** The picture itself, or what stands in for it: until it is decoded, and while its light would be one flash too many. */
  private aspect(t: number, sight: Sight, metrics: GridMetrics): Aspect {
    const { own, standIn, takeOver } = sight
    if (standIn === null) return own
    if (own.pieces.length === 0) return standIn
    if (standIn.pieces.length > 0 && !this.guard.may(t, [this.change(sight, standIn, own, metrics)])) {
      this.next = Math.min(this.next, t + RETRY)
      return standIn
    }
    takeOver()
    return own
  }

  /** Each film goes on once, however often it is on the screen. */
  private play(t: number, sights: readonly Sight[], metrics: GridMetrics, still: boolean): void {
    const films = new Map<Film, Sight[]>()
    for (const sight of sights) {
      const { image } = sight.own
      if (image instanceof Film) films.set(image, [...(films.get(image) ?? []), sight])
    }
    for (const [film, places] of films) {
      film.look(t, {
        still,
        holds: places.some(({ exhibit }) => !exhibit.reveal.isOver(t)),
        may: (shown, next) => this.guard.may(t, places.map((sight) =>
          this.change(sight, { ...sight.own, image: shown }, { ...sight.own, image: next }, metrics))),
      })
      this.next = Math.min(this.next, film.nextChange(t))
    }
  }

  private change(sight: Sight, from: Aspect, to: Aspect, metrics: GridMetrics): Change {
    const cells = cellsOf(sight, to, metrics)
    const lightOf = ({ image, source }: Aspect) => () => this.light.of(image, { ...cells, source: source ?? { x: 0, y: 0, width: image.width, height: image.height } })
    return { ...cells, record: sight.exhibit.record, shown: lightOf(from), next: lightOf(to), pieces: to.pieces.map((piece) => cellRect(sight, piece, cells, metrics)) }
  }

  private draw(t: number, { exhibit, col, row, rowsInView, hidden }: Sight, { image, source, pieces }: Aspect, metrics: GridMetrics): ScreenImage[] {
    const { bitmap, id } = image
    if (bitmap === null || pieces.length === 0) return []
    const drawn = exhibit.reveal.at(t, rowsInView, hidden)
    return pieces.map((piece) => {
      const revealed = (drawn - piece.share.y) / piece.share.height
      return {
        id, source: bitmap, ...partOf(image, source, piece), ...areaOf(col, row, piece, metrics),
        // The last sums of a finished picture must not leave a glowing line because of rounding.
        revealed: revealed > 1 - EXACT ? 1 : Math.max(0, revealed),
      }
    })
  }
}

/** Whether another picture may take the place of the one there without the program printing anything. */
const mayTurn = ({ own, standIn }: Sight): boolean => own.image instanceof Film || standIn !== null

const areaOf = (col: number, row: number, { left, top, width, height }: Piece, { cellWidth, cellHeight, originX, originY }: GridMetrics) =>
  ({ x: originX + (col + left) * cellWidth, y: originY + (row + top) * cellHeight, width: width * cellWidth, height: height * cellHeight })

const areasOf = ({ col, row, own, standIn }: Sight, metrics: GridMetrics): CellRect[] =>
  (own.pieces.length > 0 ? own : standIn ?? own).pieces.map((piece) => ({ ...areaOf(col, row, piece, metrics), col: 0, row: 0, cols: 1, rows: 1 }))

/** Cells for the measuring of light: never finer than the pixels. */
function cellsOf(sight: Sight, { image, source, pieces: [piece] }: Aspect, { cellWidth, cellHeight }: GridMetrics): Pick<Change, 'cols' | 'rows'> {
  const { width, height } = source ?? image
  const count = (length: number, most: number): number => Math.max(1, Math.min(most, Math.round(length / LIGHT_CELL)))
  const { frame } = sight.exhibit.request
  const whole = piece === undefined ? frame : { width: piece.width / piece.share.width, height: piece.height / piece.share.height }
  return { cols: count(whole.width * cellWidth, Math.min(MOST_CELLS.cols, width)), rows: count(whole.height * cellHeight, Math.min(MOST_CELLS.rows, height)) }
}

/** The cells that a piece touches, and where all of them lie. */
function cellRect({ col, row }: Sight, piece: Piece, { cols, rows }: Pick<Change, 'cols' | 'rows'>, metrics: GridMetrics): CellRect {
  const { share } = piece
  const { x, y, width, height } = areaOf(col, row, piece, metrics)
  const [cellWidth, cellHeight] = [width / share.width / cols, height / share.height / rows]
  const [left, top] = [Math.floor(share.x * cols + EXACT), Math.floor(share.y * rows + EXACT)]
  const [right, bottom] = [Math.ceil((share.x + share.width) * cols - EXACT), Math.ceil((share.y + share.height) * rows - EXACT)]
  return {
    col: left, row: top, cols: right - left, rows: bottom - top,
    x: x - (share.x * cols - left) * cellWidth, y: y - (share.y * rows - top) * cellHeight, width: (right - left) * cellWidth, height: (bottom - top) * cellHeight,
  }
}
