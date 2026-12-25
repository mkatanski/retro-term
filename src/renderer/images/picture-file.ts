import { fitsLimits } from './limits'

export interface PictureFile {
  readonly type: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'
  /** Pixels as they are shown, with the orientation a camera noted already applied. Chrome ignores that of WebP files. */
  readonly width: number
  readonly height: number
}

type Size = Pick<PictureFile, 'width' | 'height'>

const ORIENTATION_TAG = 0x112
const START_OF_SCAN = 0xda

const startsWith = (bytes: Uint8Array, at: number, text: string): boolean =>
  at + text.length <= bytes.length && [...text].every((char, index) => bytes[at + index] === char.charCodeAt(0))

/** Orientations 5 to 8 lie on their side. `from` is the start of the TIFF structure in EXIF data. */
function liesOnItsSide(view: DataView, from: number, to: number): boolean {
  if (from + 14 > to) return false
  const littleEndian = view.getUint16(from) === 0x4949
  const entries = from + view.getUint32(from + 4, littleEndian)
  if (entries + 2 > to) return false
  const count = view.getUint16(entries, littleEndian)
  for (let index = 0, at = entries + 2; index < count && at + 12 <= to; index += 1, at += 12) {
    if (view.getUint16(at, littleEndian) !== ORIENTATION_TAG) continue
    const isOneShort = view.getUint16(at + 2, littleEndian) === 3 && view.getUint32(at + 4, littleEndian) === 1
    const orientation = view.getUint16(at + 8, littleEndian)
    return isOneShort && orientation >= 5 && orientation <= 8
  }
  return false
}

const turned = ({ width, height }: Size): Size => ({ width: height, height: width })

function pngSize(bytes: Uint8Array, view: DataView): Size | null {
  if (bytes.length < 24) return null
  const size = { width: view.getUint32(16), height: view.getUint32(20) }
  // The orientation counts only in front of the pixels.
  for (let at = 8; at + 8 <= bytes.length && !startsWith(bytes, at + 4, 'IDAT');) {
    const end = at + 8 + view.getUint32(at)
    if (startsWith(bytes, at + 4, 'eXIf')) return liesOnItsSide(view, at + 8, Math.min(end, bytes.length)) ? turned(size) : size
    at = end + 4
  }
  return size
}

/** The header is often wrong. Decoders make the picture large enough for the first frame. */
function gifSize(bytes: Uint8Array, view: DataView): Size | null {
  if (bytes.length < 13 || (!startsWith(bytes, 4, '7a') && !startsWith(bytes, 4, '9a'))) return null
  const flags = bytes[10] ?? 0
  let at = 13 + ((flags & 0x80) === 0 ? 0 : 3 * 2 ** ((flags & 7) + 1))
  while (bytes[at] === 0x21) {
    at += 2
    for (let length = bytes[at] ?? 0; length !== 0; length = bytes[at] ?? 0) at += 1 + length
    at += 1
  }
  if (bytes[at] !== 0x2c || at + 9 > bytes.length) return null
  const [left, top, width, height] = [1, 3, 5, 7].map((offset) => view.getUint16(at + offset, true)) as [number, number, number, number]
  return { width: Math.max(view.getUint16(6, true), left + width), height: Math.max(view.getUint16(8, true), top + height) }
}

function webpSize(bytes: Uint8Array, view: DataView): Size | null {
  if (bytes.length < 30) return null
  if (startsWith(bytes, 12, 'VP8X')) {
    // 24 bits each, less one.
    return { width: (view.getUint32(24, true) & 0xffffff) + 1, height: (view.getUint32(26, true) >>> 8) + 1 }
  }
  if (startsWith(bytes, 12, 'VP8L')) {
    const bits = view.getUint32(21, true)
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  return startsWith(bytes, 12, 'VP8 ') ? { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff } : null
}

const isStartOfFrame = (marker: number): boolean =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
/** Stand alone: a stuffed zero, TEM and the restart markers. */
const hasNoLength = (marker: number): boolean => marker === 0 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)
/** Frames, tables, application data and comments. All others end the picture for its decoder, or make it an error. */
const isSegment = (marker: number): boolean =>
  (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc8) || (marker >= 0xdb && marker <= 0xdd) || (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe

/** Goes from marker to marker exactly as libjpeg does: a file must not be able to show us another frame than it does. */
function jpegSize(bytes: Uint8Array, view: DataView): Size | null {
  let size: Size | null = null
  let isTurned: boolean | null = null
  let at = 2
  for (;;) {
    while (at < bytes.length && bytes[at] !== 0xff) at += 1
    while (bytes[at] === 0xff) at += 1
    const marker = bytes[at] ?? START_OF_SCAN
    at += 1
    if (marker === START_OF_SCAN) return size !== null && isTurned === true ? turned(size) : size
    if (hasNoLength(marker)) continue
    if (!isSegment(marker) || at + 2 > bytes.length) return null
    const length = view.getUint16(at)
    if (length < 2) return null
    if (isStartOfFrame(marker) && at + 7 <= bytes.length) size ??= { width: view.getUint16(at + 5), height: view.getUint16(at + 3) }
    if (marker === 0xe1 && startsWith(bytes, at + 2, 'Exif\0')) isTurned ??= liesOnItsSide(view, at + 8, Math.min(bytes.length, at + length))
    at += length
  }
}

/**
 * Type and size of a picture file from its first bytes: the cursor has to move past the picture at once, long before
 * it is decoded, and nothing may be decoded that is larger than allowed. Where a file can be read in more than one way
 * this follows Chrome. Null for anything that is not a picture this terminal shows.
 */
export function readPictureFile(bytes: Uint8Array): PictureFile | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let type: PictureFile['type']
  let size: Size | null
  if (startsWith(bytes, 0, '\u{89}PNG\r\n\u{1a}\n')) [type, size] = ['image/png', pngSize(bytes, view)]
  else if (startsWith(bytes, 0, '\u{ff}\u{d8}\u{ff}')) [type, size] = ['image/jpeg', jpegSize(bytes, view)]
  else if (startsWith(bytes, 0, 'GIF8')) [type, size] = ['image/gif', gifSize(bytes, view)]
  else if (startsWith(bytes, 0, 'RIFF') && startsWith(bytes, 8, 'WEBP')) [type, size] = ['image/webp', webpSize(bytes, view)]
  else return null
  return size !== null && fitsLimits(size.width, size.height) ? { type, ...size } : null
}
