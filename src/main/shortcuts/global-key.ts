import type { DropDownState } from '@shared/ipc'

/** The part of Electron's `globalShortcut` this app uses. */
export interface ShortcutRegistrar {
  /** False when macOS does not give the shortcut away. */
  register(accelerator: string, onPress: () => void): boolean
  unregister(accelerator: string): void
}

export interface GlobalKeyOptions {
  readonly registrar: ShortcutRegistrar
  readonly onPress: () => void
  readonly onState: (state: DropDownState) => void
}

/** The one shortcut that works in every app. */
export class GlobalKey {
  readonly #options: GlobalKeyOptions
  #wanted: string | null = null
  #registered: string | null = null
  #suspended = false
  #state: DropDownState = 'off'

  constructor(options: GlobalKeyOptions) {
    this.#options = options
  }

  get state(): DropDownState {
    return this.#state
  }

  set(accelerator: string | null): void {
    if (accelerator === this.#wanted) return
    this.#wanted = accelerator
    this.#update()
  }

  /** Another app may have let go of it. */
  retry(): void {
    if (this.#state === 'taken') this.#update()
  }

  /**
   * Given back while a shortcut is recorded, so that the page can hear it. Electron's own `setSuspended` would let
   * every registration fail meanwhile.
   */
  suspend(on: boolean): void {
    if (on === this.#suspended) return
    this.#suspended = on
    this.#update()
  }

  dispose(): void {
    this.#wanted = null
    this.#release()
  }

  #update(): void {
    this.#release()
    if (this.#suspended) return
    if (this.#wanted !== null && this.#options.registrar.register(this.#wanted, this.#options.onPress)) this.#registered = this.#wanted
    this.#setState(this.#wanted === null ? 'off' : this.#registered === null ? 'taken' : 'ready')
  }

  #release(): void {
    if (this.#registered !== null) this.#options.registrar.unregister(this.#registered)
    this.#registered = null
  }

  #setState(state: DropDownState): void {
    if (state === this.#state) return
    this.#state = state
    this.#options.onState(state)
  }
}
