import type { VectorScene } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { StrokeList, type Pen } from '../gpu/pictures'
import type { Progress } from './progress'
import { PAUSE_SECONDS } from './watch-progress'

/** From one value to the next: over by the time that another one may come. */
export const GLIDE_SECONDS = PAUSE_SECONDS

/** The idle rate is enough for something this small (NFR-03). */
const BEAT = 1 / 30
/** Displays do not keep to their beat exactly: a frame that comes this early is not sent away, or every third would be lost. */
const EARLY = 0.002

/**
 * CSS px at scale 1. The text begins TEXT_INSET below the edge of the glass at the least, so there is room for a line
 * with its glow between the two, whatever the size of the letters.
 */
const FROM_EDGE = 22
const DASH = 14
const DASH_GAP = 9
const BAR_HEIGHT = 8
const BAR_GAP = 5
const CROSS = 4

/** What is still to be done: just to be seen, in every state. */
const REST: Pen = { width: 1.2, light: 0.34 }
const DONE: Pen = { width: 2.6, light: 1 }
const TIP: Pen = { width: 5, light: 1.5 }
const FAILED: Pen = { width: 3.2, light: 1.7 }
const HELD: Pen = { width: 2, light: 0.6 }
const BAR: Pen = { width: 2.4, light: 1.2 }

/** Of the length of the line, for the piece that wanders while nobody knows how long it will take. */
const PIECE = 0.18
const STILL_PIECE = 1 / 3
/** Seconds from one end to the other. */
const CROSSING = 2.6

export interface ProgressLineView extends Pick<GridMetrics, 'originX'> {
  /** Of the screen, CSS px. */
  readonly width: number
  readonly scale: number
  /** Reduced motion or no effects: nothing glides or wanders. */
  readonly still: boolean
}

/** A thin line of light at the top edge of the raster, above the text (TERM-13). */
export interface ProgressLine {
  /**
   * `channel` is whose progress it is: that of another one takes its place without a glide. `progress` is the same
   * object while it is the same, see ProgressWatch.at().
   */
  frame(t: number, channel: unknown, progress: Progress | null, view: ProgressLineView): VectorScene | null
  /** When the drawing will be another one by itself; Infinity for never. */
  nextChange(t: number): number
}

interface Shown {
  readonly channel: unknown
  readonly progress: Progress
  readonly view: ProgressLineView
  readonly since: number
  /** Where the lit part ended before, 0..1. */
  readonly from: number
}

const isSameView = (one: ProgressLineView, other: ProgressLineView): boolean =>
  one.width === other.width && one.scale === other.scale && one.originX === other.originX && one.still === other.still

/** The program has not said how far it got: then it is about all of the work. */
const shareOf = ({ value }: Progress): number => (value ?? 100) / 100

const endAt = ({ progress, view, since, from }: Shown, t: number): number => {
  const to = shareOf(progress)
  const passed = view.still ? 1 : Math.min(1, Math.max(0, (t - since) / GLIDE_SECONDS))
  return from + (to - from) * passed
}

/** Where the wandering piece begins, 0..1 - PIECE: back and forth, slower at the ends. */
const pieceAt = (seconds: number): number => ((1 - Math.cos((Math.PI * seconds) / CROSSING)) / 2) * (1 - PIECE)

function draw(strokes: StrokeList, shown: Shown, t: number): void {
  const { progress: { state }, view: { width, scale, originX, still } } = shown
  const [left, right, y] = [originX, width - originX, FROM_EDGE * scale]
  const pen = ({ width: own, light }: Pen): Pen => ({ width: own * scale, light })
  const at = (share: number): number => left + (right - left) * share
  const line = (from: number, to: number, own: Pen): void => { strokes.line(from, y, to, y, pen(own)) }
  const end = at(endAt(shown, t))

  strokes.clear()
  line(left, right, REST)
  switch (state) {
    case 'value':
      line(left, end, DONE)
      strokes.dot(end, y, pen(TIP))
      break
    case 'unknown': {
      const [from, length] = still ? [(1 - STILL_PIECE) / 2, STILL_PIECE] : [pieceAt(t - shown.since), PIECE]
      line(at(from), at(from + length), DONE)
      break
    }
    case 'error': {
      // Broken off, with a cross where it stopped.
      const stop = Math.min(right - CROSS * scale, Math.max(left + CROSS * scale, end))
      for (let x = left; x + (DASH + DASH_GAP) * scale <= stop - CROSS * scale; x += (DASH + DASH_GAP) * scale) line(x, x + DASH * scale, FAILED)
      for (const turn of [-1, 1]) strokes.line(stop - CROSS * scale, y - turn * CROSS * scale, stop + CROSS * scale, y + turn * CROSS * scale, pen(FAILED))
      break
    }
    case 'paused': {
      // Dimmed, with the two bars of a pause.
      const stop = Math.min(right - BAR_GAP * scale, Math.max(left, end))
      line(left, stop, HELD)
      for (const x of [stop, stop + BAR_GAP * scale]) strokes.line(x, y - (BAR_HEIGHT / 2) * scale, x, y + (BAR_HEIGHT / 2) * scale, pen(BAR))
    }
  }
}

export function createProgressLine(): ProgressLine {
  const strokes = new StrokeList()
  let shown: Shown | null = null
  let due = Number.POSITIVE_INFINITY

  const isMoving = ({ progress, view, since, from }: Shown, t: number): boolean =>
    !view.still && (progress.state === 'unknown' || (from !== shareOf(progress) && t < since + GLIDE_SECONDS))

  return {
    frame(t, channel, progress, view) {
      if (progress === null) {
        shown = null
        due = Number.POSITIVE_INFINITY
        return null
      }
      const before = shown?.channel === channel ? shown : null
      if (before?.progress === progress) shown = isSameView(before.view, view) ? before : { ...before, view: { ...view } }
      else {
        const from = before === null || before.progress.value === null ? shareOf(progress) : endAt(before, t)
        shown = { channel, progress, view: { ...view }, since: t, from }
      }
      if (shown !== before) due = t
      if (t >= due) {
        draw(strokes, shown, t)
        due = isMoving(shown, t) ? t + BEAT - EARLY : Number.POSITIVE_INFINITY
      }
      return strokes
    },
    nextChange: (t) => Math.max(t, due),
  }
}
