/** The part of the Dock that calls need. */
export interface DockTile {
  /** Hops once and returns what `cancelBounce` needs. */
  bounce(): number
  cancelBounce(id: number): void
  /** An empty text takes the badge away. */
  setBadge(text: string): void
}

/** Shows on the Dock icon that channels are calling, as long as the user is in another app (CALL-05). */
export class CallBadge {
  readonly #dock: DockTile
  #inFront: boolean
  #enabled: boolean
  #calls = 0
  #shown = ''
  #bounce: number | null = null

  constructor(dock: DockTile, { inFront, enabled }: { readonly inFront: boolean; readonly enabled: boolean }) {
    this.#dock = dock
    this.#inFront = inFront
    this.#enabled = enabled
  }

  setCalls(count: number): void {
    const isNew = count > this.#calls
    this.#calls = count
    this.#update()
    if (isNew && this.#enabled && !this.#inFront) this.#bounce = this.#dock.bounce()
  }

  setInFront(on: boolean): void {
    this.#inFront = on
    // Coming to the front ends a bounce without our help.
    if (on) this.#bounce = null
    this.#update()
  }

  setEnabled(on: boolean): void {
    this.#enabled = on
    this.#update()
  }

  /** For an icon that has just come back to the Dock and may have lost its badge. */
  refresh(): void {
    if (this.#shown !== '') this.#dock.setBadge(this.#shown)
  }

  #update(): void {
    const text = this.#enabled && !this.#inFront && this.#calls > 0 ? String(this.#calls) : ''
    if (text === this.#shown) return
    this.#shown = text
    this.#dock.setBadge(text)
    if (text !== '' || this.#bounce === null) return
    this.#dock.cancelBounce(this.#bounce)
    this.#bounce = null
  }
}
