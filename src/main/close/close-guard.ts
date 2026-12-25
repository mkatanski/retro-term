/** Asks the user. True: close, although these programs end with it. */
export interface CloseDialog {
  ask(jobs: readonly string[]): Promise<boolean>
}

export interface CloseGuardOptions {
  /** Quitting goes this way as well: Electron closes the window first, and stays when that is prevented. */
  readonly window: {
    on(event: 'close', listener: (event: { preventDefault: () => void }) => void): unknown
    close(): void
  }
  readonly dialog: CloseDialog
  /** What would be lost. Must answer in a short time. */
  readonly jobs: () => Promise<readonly string[]>
  /** `confirmClose` of the settings. */
  readonly confirms: () => boolean
  /** Brings the window to where the user sees it, and with it the question. */
  readonly present: () => void
  /** Milliseconds. */
  readonly now: () => number
}

/** For this long after macOS has said that it ends, nothing is asked. It may still be called off. */
export const SYSTEM_ENDS_MS = 60_000

/** Asks before the window closes with programs running in it (APP-11). Whatever goes wrong, it closes. */
export class CloseGuard {
  readonly #options: CloseGuardOptions
  #state: 'open' | 'looking' | 'asking' | 'closed' = 'open'
  #systemEndedAt = Number.NEGATIVE_INFINITY

  constructor(options: CloseGuardOptions) {
    this.#options = options
    options.window.on('close', (event) => {
      if (this.#mayClose()) {
        this.#state = 'closed'
        return
      }
      event.preventDefault()
      if (this.#state === 'open') void this.#look()
      else if (this.#state === 'asking') options.present()
    })
  }

  get isAsking(): boolean {
    return this.#state === 'asking'
  }

  /** macOS is about to shut down, or the user logs out: they have been asked already, and nothing may hold that up. */
  systemEnds(): void {
    this.#systemEndedAt = this.#options.now()
  }

  #mayClose(): boolean {
    const { confirms, now } = this.#options
    return this.#state === 'closed' || !confirms() || now() - this.#systemEndedAt < SYSTEM_ENDS_MS
  }

  async #look(): Promise<void> {
    this.#state = 'looking'
    const jobs = await this.#options.jobs().catch(() => [])
    const mayClose = jobs.length === 0 || (await this.#ask(jobs))
    // Meanwhile it may have closed in another way.
    if (this.#isClosed()) return
    this.#state = mayClose ? 'closed' : 'open'
    if (mayClose) this.#options.window.close()
  }

  async #ask(jobs: readonly string[]): Promise<boolean> {
    const { present, dialog } = this.#options
    if (this.#isClosed()) return true
    this.#state = 'asking'
    try {
      present()
      return await dialog.ask(jobs)
    } catch (error) {
      console.error('Could not ask before closing:', error)
      return true
    }
  }

  #isClosed(): boolean {
    return this.#state === 'closed'
  }
}
