import { STROKE_FLOATS, type VectorScene } from '../contracts/pictures'
import type { Pen } from '../gpu/pictures'
import type { Box } from './box'
import type { Strokes } from './strokes'

/** Of all scenes together: as many as fit into a frame (API-08), see the lab scene `scene-perf`. */
export const MOST_STROKES = 16_384
/**
 * So much may be done for them, counted in strokes: also those off the screen are tried, and that takes time (NFR-09).
 * The fullest scenes of the lab scene `scene-perf` need five sixths of it.
 */
export const MOST_WORK = 3 * MOST_STROKES
/** How many times over the strokes of a frame may cover the screen. */
export const MOST_COVER = 8

const FIRST_CAPACITY = 256
/** Dimmer than this cannot be told from the raster. */
const LEAST_LIGHT = 0.02
const HOTTEST = 2
/** The soft edge of a stroke, both sides together. CSS px. */
const EDGE = 1
/** The thinnest pen there is on any display. CSS px. */
export const LEAST_WIDTH = 1

export interface BrushMark {
  readonly count: number
  readonly cover: number
  readonly work: number
}

const EVERYWHERE: Box = { left: Number.NEGATIVE_INFINITY, top: Number.NEGATIVE_INFINITY, right: Number.POSITIVE_INFINITY, bottom: Number.POSITIVE_INFINITY }

/**
 * Draws for scenes: every stroke is turned, cut to the area of its scene (its axis is; the pen may reach over the edge
 * by half its width, unless there is a wall) and counted. It is the drawing at the same time, like StrokeList, and allocates nothing while it draws.
 */
export class Brush implements VectorScene, Strokes {
  #strokes = new Float32Array(FIRST_CAPACITY * STROKE_FLOATS)
  #count = 0
  #revision = 0
  /** Area of all strokes so far, CSS px², and the most there may be. */
  #cover = 0
  #allCover = 0
  #work = 0
  /** Where the share ends of whoever draws now. */
  #mostStrokes = MOST_STROKES
  #mostCover = 0
  #mostWork = MOST_WORK
  #isFull = false
  #clip = EVERYWHERE
  #walls: Box | null = null
  #window: Box | null = null
  #isTurned = false
  #cos = 1
  #sin = 0
  #middleX = 0
  #middleY = 0
  /** The stroke in hand. */
  #x0 = 0
  #y0 = 0
  #x1 = 0
  #y1 = 0

  get strokes(): Float32Array {
    return this.#strokes
  }

  get count(): number {
    return this.#count
  }

  get revision(): number {
    return this.#revision
  }

  /** Something was left out. */
  get isFull(): boolean {
    return this.#isFull
  }

  /** What has been done for this frame so far, in strokes: drawn, tried, or worth as much. */
  get work(): number {
    return this.#work
  }

  /** How much more may be done. */
  get room(): number {
    return this.#mostWork - this.#work
  }

  /** Highest and lowest place that can still be seen, as counted before the turn. */
  get reach(): { readonly top: number; readonly bottom: number } {
    const { left, top, right, bottom } = this.#clip
    let reach = { top, bottom }
    if (this.#isTurned) {
      const back = (x: number, y: number): number => this.#middleY + (y - this.#middleY) * this.#cos - (x - this.#middleX) * this.#sin
      const corners = [back(left, top), back(right, top), back(left, bottom), back(right, bottom)]
      reach = { top: Math.min(...corners), bottom: Math.max(...corners) }
    }
    return this.#window === null ? reach : { top: Math.max(reach.top, this.#window.top), bottom: Math.min(reach.bottom, this.#window.bottom) }
  }

  /** An empty drawing for a screen of this size, CSS px. */
  begin(width: number, height: number): void {
    this.#count = 0
    this.#cover = 0
    this.#work = 0
    this.#allCover = MOST_COVER * width * height
    this.allot(1)
    this.#revision += 1
    this.clipTo(EVERYWHERE)
    this.closeWindow()
    this.straight()
  }

  /** What follows is by the first of so many who have not drawn yet: it gets an even share of what is left. */
  allot(waiting: number): void {
    this.#mostStrokes = this.#count + Math.floor((MOST_STROKES - this.#count) / waiting)
    this.#mostCover = this.#cover + (this.#allCover - this.#cover) / waiting
    this.#mostWork = this.#work + Math.floor((MOST_WORK - this.#work) / waiting)
    this.#isFull = false
  }

  /** `walls` lie around the box, and not even a pen reaches over them. */
  clipTo(box: Box, walls: Box | null = null): void {
    this.#clip = box
    this.#walls = walls
  }

  /** Until closeWindow() strokes are cut to this box as well, before they are turned. */
  openWindow(box: Box): void {
    this.#window = box
  }

  closeWindow(): void {
    this.#window = null
  }

  /** What follows is turned by `angle` radians, clockwise, around this point, until straight(). */
  turn(angle: number, x: number, y: number): void {
    this.#isTurned = angle !== 0
    this.#cos = Math.cos(angle)
    this.#sin = Math.sin(angle)
    this.#middleX = x
    this.#middleY = y
  }

  straight(): void {
    this.#isTurned = false
  }

  mark(): BrushMark {
    return { count: this.#count, cover: this.#cover, work: this.#work }
  }

  /** The part of a whole frame that was used up since then, 0..1. */
  usedSince({ count, cover, work }: BrushMark): number {
    return Math.max((this.#count - count) / MOST_STROKES, (this.#cover - cover) / this.#allCover, (this.#work - work) / MOST_WORK)
  }

  /** Forgets what was drawn since then, though not the work. */
  backTo({ count, cover }: BrushMark): void {
    this.#count = count
    this.#cover = cover
    this.#isFull = false
  }

  /** Counts work besides strokes. False when that was too much. */
  spend(steps: number): boolean {
    if (this.#work + steps > this.#mostWork) {
      this.#work = this.#mostWork
      this.#isFull = true
    } else this.#work += steps
    return !this.#isFull
  }

  /**
   * Gives a stroke that is drawn another light: its pieces end at `ends`, 0..1, and get these. Where there is no room for
   * so many strokes, all of it gets as dark as its darkest piece.
   */
  dim(index: number, ends: readonly number[], lights: readonly number[]): void {
    const strokes = this.#strokes
    const at = index * STROKE_FLOATS
    const [x = 0, y = 0, right = 0, bottom = 0, width = 0, , own = 0] = strokes.subarray(at, at + STROKE_FLOATS)
    if (lights.length === 1 || this.#count + lights.length - 1 > MOST_STROKES) {
      strokes[at + 5] = Math.min(...lights)
      return
    }
    let from = 0
    lights.forEach((light, piece) => {
      const to = ends[piece] ?? 1
      this.#put(piece === 0 ? index : this.#count++, x + (right - x) * from, y + (bottom - y) * from, x + (right - x) * to, y + (bottom - y) * to, width, light, own)
      from = to
    })
  }

  line(x0: number, y0: number, x1: number, y1: number, { width, light }: Pen): void {
    this.stroke(x0, y0, x1, y1, width, light)
  }

  /** `own`: see STROKE_FLOATS. */
  stroke(x0: number, y0: number, x1: number, y1: number, width: number, light: number, own = 0): void {
    if (this.#isFull || !this.spend(1) || light < LEAST_LIGHT) return
    this.#x0 = x0
    this.#y0 = y0
    this.#x1 = x1
    this.#y1 = y1
    if (this.#window !== null && !this.#cut(this.#window)) return
    if (this.#isTurned) this.#rotate()
    if (!this.#cut(this.#clip)) return
    if (this.#walls !== null && !this.#moveInside(this.#walls, width)) return
    const cover = (Math.hypot(this.#x1 - this.#x0, this.#y1 - this.#y0) + width) * (width + EDGE)
    if (this.#count >= this.#mostStrokes || this.#cover + cover > this.#mostCover) {
      this.#isFull = true
      return
    }
    this.#cover += cover
    this.#put(this.#count, this.#x0, this.#y0, this.#x1, this.#y1, width, light > HOTTEST ? HOTTEST : light, own)
    this.#count += 1
  }

  #put(index: number, x0: number, y0: number, x1: number, y1: number, width: number, light: number, own: number): void {
    let at = index * STROKE_FLOATS
    if (at >= this.#strokes.length) {
      const larger = new Float32Array(this.#strokes.length * 2)
      larger.set(this.#strokes)
      this.#strokes = larger
    }
    const strokes = this.#strokes
    strokes[at++] = x0
    strokes[at++] = y0
    strokes[at++] = x1
    strokes[at++] = y1
    strokes[at++] = width
    strokes[at++] = light
    strokes[at] = own
  }

  #rotate(): void {
    const [cos, sin, middleX, middleY] = [this.#cos, this.#sin, this.#middleX, this.#middleY]
    const [dx0, dy0, dx1, dy1] = [this.#x0 - middleX, this.#y0 - middleY, this.#x1 - middleX, this.#y1 - middleY]
    this.#x0 = middleX + dx0 * cos - dy0 * sin
    this.#y0 = middleY + dx0 * sin + dy0 * cos
    this.#x1 = middleX + dx1 * cos - dy1 * sin
    this.#y1 = middleY + dx1 * sin + dy1 * cos
  }

  /** Moves the ends so far away from the walls that the pen has room. A line that runs along one is seen beside it. False without room. */
  #moveInside({ left, top, right, bottom }: Box, width: number): boolean {
    const reach = (Math.max(width, LEAST_WIDTH) + EDGE) / 2
    if (right - left < 2 * reach || bottom - top < 2 * reach) return false
    this.#x0 = Math.min(right - reach, Math.max(left + reach, this.#x0))
    this.#x1 = Math.min(right - reach, Math.max(left + reach, this.#x1))
    this.#y0 = Math.min(bottom - reach, Math.max(top + reach, this.#y0))
    this.#y1 = Math.min(bottom - reach, Math.max(top + reach, this.#y1))
    return true
  }

  /** Liang and Barsky's way. False when nothing is left. */
  #cut({ left, top, right, bottom }: Box): boolean {
    const [x, y] = [this.#x0, this.#y0]
    const [dx, dy] = [this.#x1 - x, this.#y1 - y]
    if (x >= left && x <= right && y >= top && y <= bottom && this.#x1 >= left && this.#x1 <= right && this.#y1 >= top && this.#y1 <= bottom) return true
    if ((dx === 0 && (x < left || x > right)) || (dy === 0 && (y < top || y > bottom))) return false
    let from = 0
    let to = 1
    if (dx !== 0) {
      const [a, b] = [(left - x) / dx, (right - x) / dx]
      from = Math.max(from, Math.min(a, b))
      to = Math.min(to, Math.max(a, b))
    }
    if (dy !== 0) {
      const [a, b] = [(top - y) / dy, (bottom - y) / dy]
      from = Math.max(from, Math.min(a, b))
      to = Math.min(to, Math.max(a, b))
    }
    if (from > to) return false
    this.#x0 = x + dx * from
    this.#y0 = y + dy * from
    this.#x1 = x + dx * to
    this.#y1 = y + dy * to
    return true
  }
}
