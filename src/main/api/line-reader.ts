const NEWLINE = 0x0a

export type Line =
  | { readonly kind: 'text'; readonly text: string; readonly bytes: number }
  /** Not UTF-8. */
  | { readonly kind: 'broken'; readonly bytes: number }
  /** Over the limit. Reported as soon as that is known, and once. */
  | { readonly kind: 'long'; readonly bytes: number }
  /** A piece of what follows of a line that is too long. */
  | { readonly kind: 'rest'; readonly bytes: number }

/** Cuts what arrives into lines. It never holds much more than one line and one piece from the socket. */
export class LineReader {
  /** Bytes of a line at most. Counts from the next line on. */
  limit: number
  readonly #decoder = new TextDecoder('utf-8', { fatal: true })
  /** What has not been read yet lies from `#start` to `#end`; up to `#searched` there is no newline in it. */
  #data: Buffer = Buffer.alloc(0)
  #start = 0
  #end = 0
  #searched = 0
  #isSkipping = false

  constructor(limit: number) {
    this.limit = limit
  }

  /** Takes a piece over; nobody else may change it afterwards. */
  push(piece: Buffer): void {
    const waiting = this.#end - this.#start
    if (waiting === 0) {
      this.#data = piece
      this.#start = this.#searched = 0
      this.#end = piece.length
      return
    }
    if (this.#end + piece.length > this.#data.length) {
      // Twice as much as needed, so that a line that comes byte by byte is not copied for each of them.
      const larger = Buffer.allocUnsafe(2 * (waiting + piece.length))
      this.#data.copy(larger, 0, this.#start, this.#end)
      this.#data = larger
      this.#searched -= this.#start
      this.#start = 0
      this.#end = waiting
    }
    piece.copy(this.#data, this.#end)
    this.#end += piece.length
  }

  /** The next line, or null until more has arrived. */
  next(): Line | null {
    if (this.#start === this.#end) return null
    const newline = this.#data.subarray(0, this.#end).indexOf(NEWLINE, this.#searched)
    if (this.#isSkipping) {
      this.#isSkipping = newline === -1
      return { kind: 'rest', bytes: this.#take(newline === -1 ? this.#end : newline + 1).length }
    }
    if (newline !== -1) return this.#read(newline + 1, newline)
    this.#searched = this.#end
    if (this.#end - this.#start <= this.limit) return null
    this.#isSkipping = true
    return { kind: 'long', bytes: this.#take(this.#end).length }
  }

  /** What stands behind the last newline, once nothing more will come. */
  last(): Line | null {
    return this.#start === this.#end || this.#isSkipping ? null : this.#read(this.#end, this.#end)
  }

  #read(end: number, textEnd: number): Line {
    const length = textEnd - this.#start
    const taken = this.#take(end)
    const bytes = taken.length
    if (length > this.limit) return { kind: 'long', bytes }
    try {
      return { kind: 'text', text: this.#decoder.decode(taken.subarray(0, length)), bytes }
    } catch {
      return { kind: 'broken', bytes }
    }
  }

  #take(end: number): Buffer {
    const taken = this.#data.subarray(this.#start, end)
    this.#start = this.#searched = end
    return taken
  }
}
