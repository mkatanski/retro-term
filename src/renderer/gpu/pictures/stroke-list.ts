import { STROKE_FLOATS, type VectorScene } from '../../contracts/pictures'

export interface Pen {
  /** CSS px. */
  readonly width: number
  /** 1 is the light of default text; see VectorScene. */
  readonly light: number
}

const FIRST_CAPACITY = 256
/** Longest straight piece of a curve, CSS px: short enough to look round. */
const CURVE_STEP = 5

/** A drawing for the beam. Refill it with clear() and the drawing methods; the same object is the scene. */
export class StrokeList implements VectorScene {
  #strokes = new Float32Array(FIRST_CAPACITY * STROKE_FLOATS)
  #count = 0
  #revision = 0

  get strokes(): Float32Array {
    return this.#strokes
  }

  get count(): number {
    return this.#count
  }

  get revision(): number {
    return this.#revision
  }

  clear(): this {
    this.#count = 0
    this.#revision += 1
    return this
  }

  line(x0: number, y0: number, x1: number, y1: number, { width, light }: Pen): this {
    this.#makeRoomFor(1)
    this.#strokes.set([x0, y0, x1, y1, width, light, 0, 0], this.#count * STROKE_FLOATS)
    this.#count += 1
    this.#revision += 1
    return this
  }

  /** Everything from another drawing, as it is now. */
  add({ strokes, count }: VectorScene): this {
    this.#makeRoomFor(count)
    this.#strokes.set(strokes.subarray(0, count * STROKE_FLOATS), this.#count * STROKE_FLOATS)
    this.#count += count
    this.#revision += 1
    return this
  }

  dot(x: number, y: number, pen: Pen): this {
    return this.line(x, y, x, y, pen)
  }

  polyline(points: readonly (readonly [number, number])[], pen: Pen): this {
    points.slice(1).forEach(([x, y], index) => {
      const [fromX, fromY] = points[index] ?? [x, y]
      this.line(fromX, fromY, x, y, pen)
    })
    return this
  }

  rect(x: number, y: number, width: number, height: number, pen: Pen): this {
    return this.polyline([[x, y], [x + width, y], [x + width, y + height], [x, y + height], [x, y]], pen)
  }

  /** Angles in radians: 0 is straight up, positive is clockwise. */
  arc(cx: number, cy: number, radius: number, from: number, to: number, pen: Pen): this {
    const steps = Math.max(1, Math.ceil((Math.abs(to - from) * radius) / CURVE_STEP))
    const points = Array.from({ length: steps + 1 }, (_, index): [number, number] => {
      const angle = from + ((to - from) * index) / steps
      return [cx + radius * Math.sin(angle), cy - radius * Math.cos(angle)]
    })
    return this.polyline(points, pen)
  }

  circle(cx: number, cy: number, radius: number, pen: Pen): this {
    return this.arc(cx, cy, radius, 0, 2 * Math.PI, pen)
  }

  #makeRoomFor(more: number): void {
    const needed = (this.#count + more) * STROKE_FLOATS
    let { length } = this.#strokes
    if (needed <= length) return
    while (length < needed) length *= 2
    const larger = new Float32Array(length)
    larger.set(this.#strokes)
    this.#strokes = larger
  }
}
