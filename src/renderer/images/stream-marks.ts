import type { IDisposable, IParser } from '@xterm/headless'

/** Not used by any terminal known to us. */
const MARK_NUMBER = 7717
const TOKEN_BYTES = 16

/** Fills an array with random bytes and returns it. */
export type RandomBytes = (bytes: Uint8Array<ArrayBuffer>) => Uint8Array

const secureBytes: RandomBytes = (bytes) => crypto.getRandomValues(bytes)

/**
 * Things to do at a certain point of the output. The terminal parses later than the output is scanned, so whatever
 * depends on the cursor, or has to be answered in order with the terminal's own replies, waits for its mark.
 *
 * Programs write into the same stream. A token they cannot know, new for every terminal, keeps them from setting off
 * a mark that waits, at a point of their choice (NFR-09).
 */
export class StreamMarks {
  /** In the order of the output. */
  private readonly deeds = new Map<number, () => void>()
  private readonly handler: IDisposable
  private readonly token: string
  private last = 0

  constructor(parser: IParser, random: RandomBytes = secureBytes) {
    this.token = Array.from(random(new Uint8Array(TOKEN_BYTES)), (byte) => byte.toString(16).padStart(2, '0')).join('')
    this.handler = parser.registerOscHandler(MARK_NUMBER, (data) => {
      if (data.startsWith(`${this.token};`)) this.run(Number(data.slice(this.token.length + 1)))
      return true
    })
  }

  /** Marks that were given out and have not come by. */
  get waiting(): number {
    return this.deeds.size
  }

  /** Text that makes `deed` run when the terminal gets to it. */
  mark(deed: () => void): string {
    this.last += 1
    this.deeds.set(this.last, deed)
    return `\x1b]${MARK_NUMBER};${this.token};${this.last}\x07`
  }

  dispose(): void {
    this.handler.dispose()
    this.deeds.clear()
  }

  private run(id: number): void {
    const deed = this.deeds.get(id)
    // Marks come by in order: an earlier one that has not is lost.
    for (const waiting of this.deeds.keys()) {
      if (waiting > id) break
      this.deeds.delete(waiting)
    }
    deed?.()
  }
}
