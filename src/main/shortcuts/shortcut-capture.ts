export interface ShortcutCaptureOptions {
  /** Whether the user is in this window at all. */
  readonly mayStart: () => boolean
  /** Takes the keyboard away from the menu and the global shortcut, or gives it back. */
  readonly apply: (on: boolean) => void
}

/** While the page records a shortcut nothing else reacts to the keyboard. That must never outlast the recording. */
export class ShortcutCapture {
  readonly #options: ShortcutCaptureOptions
  #on = false

  constructor(options: ShortcutCaptureOptions) {
    this.#options = options
  }

  get isOn(): boolean {
    return this.#on
  }

  set(on: boolean): void {
    if (on === this.#on || (on && !this.#options.mayStart())) return
    this.#on = on
    this.#options.apply(on)
  }

  /** The page was loaded anew or has crashed, or the user has left the window or closed it. */
  end(): void {
    this.set(false)
  }
}
