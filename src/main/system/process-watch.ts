import type { ProcessInfo } from '@shared/ipc'

export interface ProcessWatchOptions {
  readonly list: (signal: AbortSignal) => Promise<readonly ProcessInfo[]>
  readonly onList: (processes: readonly ProcessInfo[]) => void
}

/** Rest between two runs, so a machine on which one takes long is not kept busy by it. */
export const PROCESS_INTERVAL_MS = 2000

/** Lists processes again and again, but only while somebody watches and the window can be seen. */
export class ProcessWatch {
  readonly #options: ProcessWatchOptions
  #watched = false
  #visible = false
  #run: AbortController | null = null
  /** Set while the rest after a run lasts, whether another one follows or not. */
  #restUntil = 0
  #timer: NodeJS.Timeout | null = null
  #complained = false

  constructor(options: ProcessWatchOptions) {
    this.#options = options
  }

  setWatched(on: boolean): void {
    this.#watched = on
    this.#update()
  }

  setVisible(on: boolean): void {
    this.#visible = on
    this.#update()
  }

  #update(): void {
    if (!this.#watched || !this.#visible) {
      if (this.#timer !== null) clearTimeout(this.#timer)
      this.#timer = null
      this.#run?.abort()
      return
    }
    // A run that was given up is still waited for; its end comes back here.
    if (this.#run !== null || this.#timer !== null) return
    this.#timer = setTimeout(() => {
      this.#timer = null
      void this.#start()
    }, Math.max(0, this.#restUntil - performance.now()))
  }

  async #start(): Promise<void> {
    const run = new AbortController()
    this.#run = run
    try {
      const processes = await this.#options.list(run.signal)
      if (!run.signal.aborted) this.#options.onList(processes)
    } catch (error) {
      if (!run.signal.aborted && !this.#complained) {
        this.#complained = true
        console.warn('The radar has no processes to show:', error)
      }
    }
    this.#run = null
    this.#restUntil = performance.now() + PROCESS_INTERVAL_MS
    this.#update()
  }
}
