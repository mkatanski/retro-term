/** Above this many characters the renderer has not parsed yet, the PTY is no longer read. */
export const HIGH_WATER_CHARS = 512 * 1024
export const LOW_WATER_CHARS = 128 * 1024

export interface Pausable {
  pause(): void
  resume(): void
}

/** Keeps a flood of output from piling up in the renderer: an unread PTY blocks the program that writes to it. */
export class FlowControl {
  readonly #source: Pausable
  #unacknowledged = 0
  #paused = false

  constructor(source: Pausable) {
    this.#source = source
  }

  get paused(): boolean {
    return this.#paused
  }

  received(chars: number): void {
    this.#unacknowledged += chars
    if (this.#paused || this.#unacknowledged <= HIGH_WATER_CHARS) return
    this.#paused = true
    this.#source.pause()
  }

  acknowledged(chars: number): void {
    this.#unacknowledged = Math.max(0, this.#unacknowledged - chars)
    if (!this.#paused || this.#unacknowledged >= LOW_WATER_CHARS) return
    this.#paused = false
    this.#source.resume()
  }
}
