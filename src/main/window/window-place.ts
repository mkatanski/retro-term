import type { WindowPlace } from '@shared/ipc'
import type { Rect } from '../../renderer/chassis/layout'

export const PLACE_INTERVAL_MS = 33

/** A window nearly as large as its display has almost no way to go; without this each point of it would count for much. */
const LEAST_WAY = 0.1

/** Where the window lies between two opposite edges of its display. */
export function placeOnDisplay(window: Rect, display: Rect): WindowPlace {
  const along = (start: number, length: number, displayStart: number, displayLength: number): number => {
    const way = Math.max((displayLength - length) / 2, displayLength * LEAST_WAY)
    const offset = start + length / 2 - (displayStart + displayLength / 2)
    return Math.min(1, Math.max(-1, offset / way))
  }
  return { x: along(window.x, window.width, display.x, display.width), y: along(window.y, window.height, display.y, display.height) }
}

export interface PlaceReporterOptions {
  readonly read: () => WindowPlace
  readonly send: (place: WindowPlace) => void
}

/** Tells the page where the window is, at most about 30 times a second while it is dragged. */
export class PlaceReporter {
  readonly #options: PlaceReporterOptions
  #sent: WindowPlace | null = null
  #timer: NodeJS.Timeout | null = null
  #movedAgain = false

  constructor(options: PlaceReporterOptions) {
    this.#options = options
  }

  moved(): void {
    if (this.#timer !== null) {
      this.#movedAgain = true
      return
    }
    const place = this.#options.read()
    if (place.x === this.#sent?.x && place.y === this.#sent.y) return
    this.#send(place)
    this.#timer = setTimeout(() => {
      this.#timer = null
      if (!this.#movedAgain) return
      this.#movedAgain = false
      this.moved()
    }, PLACE_INTERVAL_MS)
  }

  /** For a page that has just been loaded and knows nothing. */
  announce(): void {
    this.#send(this.#options.read())
  }

  dispose(): void {
    if (this.#timer !== null) clearTimeout(this.#timer)
    this.#timer = null
  }

  #send(place: WindowPlace): void {
    this.#sent = place
    this.#options.send(place)
  }
}
