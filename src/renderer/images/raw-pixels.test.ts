import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { bitmapFile, inflate, withAlpha } from './raw-pixels'

describe('raw pixels (IMG-01)', () => {
  it('wraps RGBA pixels into a bitmap file any browser decodes', async () => {
    const pixels = Uint8Array.from({ length: 24 }, (_, index) => index)
    const file = bitmapFile({ width: 3, height: 2, pixels })
    expect(file.type).toBe('image/bmp')
    const bytes = new Uint8Array(await file.arrayBuffer())
    const view = new DataView(bytes.buffer)
    expect(String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0)).toBe('BM')
    expect(view.getUint32(2, true)).toBe(bytes.length)
    expect(view.getUint32(10, true)).toBe(122)
    expect([view.getInt32(18, true), view.getInt32(22, true)]).toEqual([3, -2])
    expect([...bytes.subarray(122)]).toEqual([...pixels])
  })

  it('makes RGB opaque', () => {
    expect([...withAlpha(Uint8Array.of(1, 2, 3, 4, 5, 6))]).toEqual([1, 2, 3, 255, 4, 5, 6, 255])
  })

  it('inflates zlib data of the right length', async () => {
    const data = Uint8Array.from({ length: 5_000 }, (_, index) => index & 255)
    expect(await inflate(Uint8Array.from(deflateSync(data)), 5_000)).toEqual(data)
  })

  it('IMG-05: refuses data that is broken, too short or unpacks to more than it should', async () => {
    const packed = Uint8Array.from(deflateSync(new Uint8Array(1_000_000)))
    await expect(inflate(packed, 100)).rejects.toThrow()
    await expect(inflate(packed, 1_000_001)).rejects.toThrow()
    await expect(inflate(Uint8Array.of(1, 2, 3), 100)).rejects.toThrow()
  })
})
