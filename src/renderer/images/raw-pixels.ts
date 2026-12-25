import type { RawPicture } from './sixel-decoder'

const FILE_HEADER = 14
/** BITMAPV4HEADER: the first version whose pixels may have an alpha channel. */
const INFO_HEADER = 108
const BITFIELDS = 3

/** Pixels as a bitmap file, so they take the same way through the decoder as every other picture. */
export function bitmapFile({ width, height, pixels }: RawPicture): Blob {
  const header = new DataView(new ArrayBuffer(FILE_HEADER + INFO_HEADER))
  header.setUint16(0, 0x424d)
  header.setUint32(2, header.byteLength + pixels.length, true)
  header.setUint32(10, header.byteLength, true)
  header.setUint32(14, INFO_HEADER, true)
  header.setInt32(18, width, true)
  // Negative: the first row is the top one.
  header.setInt32(22, -height, true)
  header.setUint16(26, 1, true)
  header.setUint16(28, 32, true)
  header.setUint32(30, BITFIELDS, true)
  header.setUint32(34, pixels.length, true)
  ;[0xff, 0xff00, 0xff0000, 0xff000000].forEach((mask, index) => { header.setUint32(54 + index * 4, mask, true) })
  // "sRGB"
  header.setUint32(70, 0x73524742, true)
  return new Blob([header, pixels], { type: 'image/bmp' })
}

export function withAlpha(rgb: Uint8Array): Uint8Array<ArrayBuffer> {
  const count = Math.floor(rgb.length / 3)
  const pixels = new Uint8Array(count * 4)
  for (let index = 0, from = 0, to = 0; index < count; index += 1, from += 3, to += 4) {
    pixels[to] = rgb[from] ?? 0
    pixels[to + 1] = rgb[from + 1] ?? 0
    pixels[to + 2] = rgb[from + 2] ?? 0
    pixels[to + 3] = 255
  }
  return pixels
}

/** Unpacks zlib data that has to become exactly `length` bytes. Stops as soon as it becomes more. */
export async function inflate(packed: Uint8Array<ArrayBuffer>, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = new Uint8Array(length)
  let used = 0
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (used + value.length > length) {
      await reader.cancel()
      throw new RangeError('more pixels than announced')
    }
    bytes.set(value, used)
    used += value.length
  }
  if (used < length) throw new RangeError('fewer pixels than announced')
  return bytes
}
