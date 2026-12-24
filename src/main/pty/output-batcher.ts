export const FLUSH_INTERVAL_MS = 4
export const MAX_CHUNK_CHARS = 64 * 1024

/** Anything this short after a pause is most likely the echo of a key press. */
const ECHO_CHARS = 256

const isHighSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff

/** Joins the many small reads of a PTY into few IPC messages without delaying the echo of a key press. */
export class OutputBatcher {
  readonly #emit: (chunk: string) => void
  #pending = ''
  #timer: NodeJS.Timeout | null = null

  constructor(emit: (chunk: string) => void) {
    this.#emit = emit
  }

  push(data: string): void {
    this.#pending += data
    while (this.#pending.length >= MAX_CHUNK_CHARS) this.#send(MAX_CHUNK_CHARS)
    if (this.#timer !== null || this.#pending === '') return
    if (data.length <= ECHO_CHARS) this.#send(this.#pending.length)
    this.#startInterval()
  }

  /** Sends everything that is left, even half a surrogate pair. For the end of the stream. */
  flush(): void {
    const rest = this.#pending
    this.discard()
    if (rest !== '') this.#emit(rest)
  }

  discard(): void {
    if (this.#timer !== null) clearTimeout(this.#timer)
    this.#timer = null
    this.#pending = ''
  }

  #startInterval(): void {
    this.#timer = setTimeout(() => {
      this.#timer = null
      if (this.#send(this.#pending.length)) this.#startInterval()
    }, FLUSH_INTERVAL_MS)
  }

  /** Sends at most `length` characters, one less where the cut would split a surrogate pair. */
  #send(length: number): boolean {
    const end = isHighSurrogate(this.#pending.charCodeAt(length - 1)) ? length - 1 : length
    if (end <= 0) return false
    const chunk = this.#pending.slice(0, end)
    this.#pending = this.#pending.slice(end)
    this.#emit(chunk)
    return true
  }
}
