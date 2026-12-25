import { fitsLimits } from './limits'
import { withAlpha } from './raw-pixels'

export interface TiffPicture {
  readonly width: number
  readonly height: number
  /** R, G, B, A for every pixel. */
  pixels(): Uint8Array<ArrayBuffer>
}

const HEADER = 8
const ENTRY = 12
const SHORT = 3
const TAG = {
  width: 256, height: 257, depth: 258, compression: 259, photometric: 262, strip: 273, samples: 277, planar: 284,
} as const
const UNCOMPRESSED = 1
const RGB = 2
const INTERLEAVED = 1

/**
 * The plain TIFF files chafa sends in the iTerm2 protocol: 8 bits per channel in one uncompressed strip. Chrome cannot
 * decode TIFF, and every other kind of it is refused.
 */
export function readTiff(bytes: Uint8Array): TiffPicture | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.length < HEADER) return null
  const littleEndian = view.getUint16(0) === 0x4949
  if ((!littleEndian && view.getUint16(0) !== 0x4d4d) || view.getUint16(2, littleEndian) !== 42) return null

  const directory = view.getUint32(4, littleEndian)
  if (directory + 2 > bytes.length) return null
  const count = view.getUint16(directory, littleEndian)
  if (directory + 2 + count * ENTRY > bytes.length) return null

  const entries = new Map<number, { readonly count: number; readonly value: number }>()
  for (let index = 0, at = directory + 2; index < count; index += 1, at += ENTRY) {
    const values = view.getUint32(at + 4, littleEndian)
    // More than two short values do not fit into the entry, which then says where they are.
    const isShort = view.getUint16(at + 2, littleEndian) === SHORT && values <= 2
    entries.set(view.getUint16(at, littleEndian), {
      count: values, value: isShort ? view.getUint16(at + 8, littleEndian) : view.getUint32(at + 8, littleEndian),
    })
  }
  const single = (tag: number, otherwise: number): number => {
    const entry = entries.get(tag)
    if (entry === undefined) return otherwise
    return entry.count === 1 ? entry.value : -1
  }

  const [width, height, samples, strip] = [single(TAG.width, 0), single(TAG.height, 0), single(TAG.samples, 1), single(TAG.strip, -1)]
  const isPlain = single(TAG.compression, UNCOMPRESSED) === UNCOMPRESSED && single(TAG.photometric, -1) === RGB
    && single(TAG.planar, INTERLEAVED) === INTERLEAVED && (samples === 3 || samples === 4)
  if (!isPlain || !fitsLimits(width, height) || strip < 0) return null
  const depths = entries.get(TAG.depth)
  if (depths?.count !== samples || depths.value + samples * 2 > bytes.length) return null
  if (Array.from({ length: samples }, (_, index) => view.getUint16(depths.value + index * 2, littleEndian)).some((depth) => depth !== 8)) return null

  const end = strip + width * height * samples
  if (end > bytes.length) return null
  return { width, height, pixels: () => (samples === 4 ? new Uint8Array(bytes.subarray(strip, end)) : withAlpha(bytes.subarray(strip, end))) }
}
