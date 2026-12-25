import { MAX_ENCODED_BYTES } from './limits'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const PADDING = 64
const INVALID = 255
/** Characters decoded in one go. Where the data ends within a chunk is not known before. */
const BLOCK = 16 * 1024
/** A block becomes at most this many bytes. */
const BLOCK_BYTES = (BLOCK * 3) / 4 + 3

const VALUES = new Uint8Array(128).fill(INVALID)
;[...ALPHABET].forEach((char, value) => { VALUES[char.charCodeAt(0)] = value })
VALUES['='.charCodeAt(0)] = PADDING

/** Decodes base64 that arrives in pieces, so a large picture never exists as one long string. */
export class Base64Stream {
  private bytes = new Uint8Array(0)
  private used = 0
  /** Bits of the group of four characters that is still open. */
  private bits = 0
  private open = 0

  get length(): number {
    return this.used
  }

  /** Memory held at the moment. */
  get capacity(): number {
    return this.bytes.length
  }

  /** Takes the characters from `from` on; returns the index of the first one that is not base64, or `to`. */
  push(text: string, from: number, to: number): number {
    let at = from
    while (at < to) {
      const stop = Math.min(to, at + BLOCK)
      at = this.pushBlock(text, at, stop)
      if (at < stop) break
    }
    return at
  }

  /** Everything decoded so far, in memory of just that size. The stream starts over. */
  take(): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(this.bytes.buffer.transfer(this.used))
    this.bytes = new Uint8Array(0)
    this.used = 0
    this.open = 0
    return bytes
  }

  private pushBlock(text: string, from: number, to: number): number {
    this.reserveBlock()
    let { bits, open, used } = this
    const { bytes } = this
    let at = from
    for (; at < to; at += 1) {
      const code = text.charCodeAt(at)
      const value = code < 128 ? VALUES[code] ?? INVALID : INVALID
      if (value === INVALID) break
      if (value === PADDING) {
        // What follows the padding starts a new group: every chunk may have been encoded on its own.
        open = 0
        continue
      }
      bits = ((bits << 6) | value) & 0xffffff
      open += 1
      // Each character after the first completes a byte.
      if (open === 2) bytes[used++] = bits >> 4
      else if (open === 3) bytes[used++] = bits >> 2
      else if (open === 4) {
        bytes[used++] = bits
        open = 0
      }
    }
    this.bits = bits
    this.open = open
    this.used = used
    return at
  }

  private reserveBlock(): void {
    const needed = this.used + BLOCK_BYTES
    if (needed <= this.bytes.length) return
    const grown = new Uint8Array(Math.max(needed, Math.min(this.bytes.length * 2, MAX_ENCODED_BYTES)))
    grown.set(this.bytes.subarray(0, this.used))
    this.bytes = grown
  }
}
