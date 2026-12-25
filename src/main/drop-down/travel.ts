/**
 * It slows down on its way, so it is halfway after a fifth of the time. At 0.22 s that was within 5 frames: nobody saw
 * the monitor come down, it just was there. Keys count from the start, so nobody has to wait for it.
 */
export const LOWER_SECONDS = 0.45
export const RAISE_SECONDS = 0.3

export interface TravelOptions {
  /** Top edge of the window at the start and at the end. */
  readonly from: number
  readonly to: number
  /** Length of the way when it is not cut short by turning round. */
  readonly fullWay: number
  readonly start: number
}

const slowDown = (t: number): number => 1 - (1 - t) ** 3
const speedUp = (t: number): number => t ** 3

/** The way of the monitor over time: it drops and comes to rest, or is pulled up faster and faster. */
export class Travel {
  readonly #options: TravelOptions
  readonly #seconds: number

  constructor(options: TravelOptions) {
    this.#options = options
    const { from, to, fullWay } = options
    this.#seconds = (to > from ? LOWER_SECONDS : RAISE_SECONDS) * Math.min(1, Math.abs(to - from) / Math.max(1, fullWay))
  }

  at(t: number): number {
    const { from, to, start } = this.#options
    if (this.isDone(t)) return to
    const share = Math.max(0, (t - start) / this.#seconds)
    return Math.round(from + (to - from) * (to > from ? slowDown : speedUp)(share))
  }

  isDone(t: number): boolean {
    return t - this.#options.start >= this.#seconds
  }
}
