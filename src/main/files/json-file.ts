import { readFileSync, renameSync } from 'node:fs'
import { isRecord } from '../is-record'
import { ORDINARY_MODE, writeFileAtomic } from './write-file-atomic'

/** A knob drag changes a setting many times a second; the disk sees it at most this often. */
export const SAVE_DELAY_MS = 300

/** A JSON object on disk. No problem with the file ever reaches the caller. */
export class JsonFile {
  readonly #path: string
  readonly #mode: number
  #unsaved: unknown
  #timer: NodeJS.Timeout | null = null

  constructor(path: string, mode = ORDINARY_MODE) {
    this.#path = path
    this.#mode = mode
  }

  /** The content, or undefined when there is none. A damaged file is kept next to it as `*.damaged`. */
  read(): Record<string, unknown> | undefined {
    try {
      const content: unknown = JSON.parse(readFileSync(this.#path, 'utf8'))
      if (isRecord(content)) return content
      this.#setAside('not a JSON object')
    } catch (error) {
      if (!isMissing(error)) this.#setAside(error)
    }
    return undefined
  }

  save(value: unknown): void {
    this.#unsaved = value
    this.#timer ??= setTimeout(() => {
      this.flush()
    }, SAVE_DELAY_MS)
  }

  flush(): void {
    if (this.#timer === null) return
    clearTimeout(this.#timer)
    this.#timer = null
    try {
      writeFileAtomic(this.#path, `${JSON.stringify(this.#unsaved, null, 2)}\n`, this.#mode)
    } catch (error) {
      console.warn(`Could not save ${this.#path}:`, error)
    }
  }

  #setAside(reason: unknown): void {
    console.warn(`Ignoring ${this.#path}:`, reason)
    try {
      renameSync(this.#path, `${this.#path}.damaged`)
    } catch (error) {
      console.warn(`Could not keep a copy of ${this.#path}:`, error)
    }
  }
}

const isMissing = (error: unknown): boolean => error instanceof Error && 'code' in error && error.code === 'ENOENT'
