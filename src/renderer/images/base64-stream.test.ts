import { describe, expect, it } from 'vitest'
import { Base64Stream } from './base64-stream'
import { MAX_BASE64_CHARACTERS, MAX_ENCODED_BYTES } from './limits'

const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes)

function decode(...pieces: string[]): string {
  const stream = new Base64Stream()
  for (const piece of pieces) expect(stream.push(piece, 0, piece.length)).toBe(piece.length)
  return text(stream.take())
}

describe('Base64Stream (IMG-01)', () => {
  it('decodes text of any length, with and without padding', () => {
    expect(decode('aGVsbG8gd29ybGQ=')).toBe('hello world')
    expect(decode('aGVsbG8gd29ybGQ')).toBe('hello world')
    expect(decode('aGk=')).toBe('hi')
    expect(decode('aA==')).toBe('h')
    expect(decode('')).toBe('')
  })

  it('does not care where the pieces are cut', () => {
    const encoded = 'UGljdHVyZXMgaW4gdGhlIHRlcm1pbmFs'
    for (let cut = 0; cut <= encoded.length; cut += 1) {
      expect(decode(encoded.slice(0, cut), encoded.slice(cut))).toBe('Pictures in the terminal')
    }
  })

  it('joins pieces that were padded on their own, as chunks of the kitty protocol may be', () => {
    expect(decode('aGk=', 'IHlvdQ==')).toBe('hi you')
  })

  it('decodes every byte value', () => {
    const bytes = Uint8Array.from({ length: 768 }, (_, index) => (index * 7) & 255)
    const encoded = Buffer.from(bytes).toString('base64')
    const stream = new Base64Stream()
    stream.push(encoded, 0, encoded.length)
    expect(stream.length).toBe(768)
    expect(stream.take()).toEqual(bytes)
  })

  it('stops at the first character that is not base64', () => {
    const stream = new Base64Stream()
    expect(stream.push('aGk= you', 0, 8)).toBe(4)
    expect(stream.push('aG\u{1b}k', 0, 4)).toBe(2)
    expect(stream.push('żaba', 0, 4)).toBe(0)
    expect(stream.push('xxaGk=xx', 2, 6)).toBe(6)
  })

  it('IMG-05: gives away no more memory than the data needs', () => {
    for (const size of [1, 1_000, 20_000, 100_000]) {
      const stream = new Base64Stream()
      const encoded = Buffer.from(new Uint8Array(size)).toString('base64')
      stream.push(encoded, 0, encoded.length)
      const bytes = stream.take()
      expect(bytes.length).toBe(size)
      expect(bytes.buffer.byteLength).toBe(size)
      expect(stream.capacity).toBe(0)
    }
  })

  it('IMG-05: takes memory for data it has seen, not for the rest of the chunk', () => {
    const stream = new Base64Stream()
    const chunk = `aGk=\x07${'text '.repeat(1_000_000)}`
    expect(stream.push(chunk, 0, chunk.length)).toBe(4)
    expect(stream.capacity).toBeLessThanOrEqual(64 * 1024)
    expect(text(stream.take())).toBe('hi')
  })

  it('IMG-05: never holds more than the largest file and the rounding of one block', () => {
    const stream = new Base64Stream()
    const chunk = 'A'.repeat(1 << 20)
    for (let sent = 0; sent < MAX_BASE64_CHARACTERS; sent += chunk.length) stream.push(chunk, 0, Math.min(chunk.length, MAX_BASE64_CHARACTERS - sent))
    expect(stream.length).toBeGreaterThanOrEqual(MAX_ENCODED_BYTES)
    expect(stream.capacity).toBeLessThanOrEqual(MAX_ENCODED_BYTES + 64 * 1024)
  })
})
