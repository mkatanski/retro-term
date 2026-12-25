import { appendFileSync, writeFileSync } from 'node:fs'
import { inspect } from 'node:util'

export const MOST_ENTRIES = 20
export const LONGEST_ENTRY = 4000

/** The first errors of this run in a file, which is all that is left of them in an app started from Finder. */
export class ErrorLog {
  readonly #path: string
  readonly #now: () => Date
  #entries = 0

  constructor(path: string, now: () => Date) {
    this.#path = path
    this.#now = now
  }

  add(error: unknown): void {
    if (this.#entries === MOST_ENTRIES) return
    const entry = `${this.#now().toISOString()} ${inspect(error).slice(0, LONGEST_ENTRY)}\n`
    const write = this.#entries === 0 ? writeFileSync : appendFileSync
    this.#entries++
    try {
      write(this.#path, entry)
    } catch (problem) {
      console.warn(`Could not write ${this.#path}:`, problem)
    }
  }
}
