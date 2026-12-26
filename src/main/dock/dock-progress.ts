import type { DockProgress } from '@shared/ipc'

/** The part of the Dock that progress needs. */
export interface DockProgressTile {
  /** Null takes the bar away. */
  setProgress(progress: DockProgress): void
}

/** Shows on the Dock icon how far the channel shown is, as long as the user is in another app (TERM-15). */
export class DockProgressBar {
  readonly #dock: DockProgressTile
  #inFront: boolean
  #enabled: boolean
  #progress: DockProgress = null
  #shown: DockProgress = null

  constructor(dock: DockProgressTile, { inFront, enabled }: { readonly inFront: boolean; readonly enabled: boolean }) {
    this.#dock = dock
    this.#inFront = inFront
    this.#enabled = enabled
  }

  set(progress: DockProgress): void {
    this.#progress = progress
    this.#update()
  }

  setInFront(on: boolean): void {
    this.#inFront = on
    this.#update()
  }

  setEnabled(on: boolean): void {
    this.#enabled = on
    this.#update()
  }

  /** For an icon that has just come back to the Dock and may have lost its bar. */
  refresh(): void {
    if (this.#shown !== null) this.#dock.setProgress(this.#shown)
  }

  #update(): void {
    const progress = this.#enabled && !this.#inFront ? this.#progress : null
    if (progress === this.#shown) return
    this.#shown = progress
    this.#dock.setProgress(progress)
  }
}
