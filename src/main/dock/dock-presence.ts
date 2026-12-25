export interface DockPresenceActions {
  readonly leave: () => void
  readonly comeBack: () => void
}

/**
 * Electron ignores a hide within a second of a show, because a quick change of both makes macOS leave dead icons in
 * the Dock. It also takes the focus away for two seconds when the icon comes back while the app is still in use.
 */
export const COME_BACK_MS = 1200

/** The app is not in the Dock while the monitor hangs over other apps. */
export class DockPresence {
  readonly #actions: DockPresenceActions
  #away = false
  #timer: NodeJS.Timeout | null = null

  constructor(actions: DockPresenceActions) {
    this.#actions = actions
  }

  leave(): void {
    this.#cancel()
    if (this.#away) return
    this.#away = true
    this.#actions.leave()
  }

  comeBackSoon(): void {
    if (!this.#away) return
    this.#cancel()
    this.#timer = setTimeout(() => {
      this.comeBackNow()
    }, COME_BACK_MS)
  }

  comeBackNow(): void {
    this.#cancel()
    if (!this.#away) return
    this.#away = false
    this.#actions.comeBack()
  }

  #cancel(): void {
    if (this.#timer !== null) clearTimeout(this.#timer)
    this.#timer = null
  }
}
