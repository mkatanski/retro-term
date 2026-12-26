import type { ImageSource, PixelRect } from './image-store'
import type { KittyControl } from './kitty-control'
import { fitsLimits } from './limits'
import { readPictureFile } from './picture-file'
import type { PixelSize } from './picture-frame'
import { bitmapFile, inflate, withAlpha } from './raw-pixels'

export type Outcome = { readonly source: ImageSource } | { readonly error: string }

const PNG = 100
const BYTES_PER_PIXEL: Readonly<Partial<Record<number, number>>> = { 24: 3, 32: 4 }

/** Bare pixels instead of a file of a picture. */
export const isRaw = ({ format }: KittyControl): boolean => format !== PNG

/** What is wrong with a picture, whatever its data are; null for nothing. */
export function uploadRefusal({ format, width, height, compression }: KittyControl): string | null {
  if (compression !== '' && compression !== 'z') return 'EINVAL:unknown compression'
  if (format === PNG) return compression === '' ? null : 'EINVAL:compressed files are not supported'
  if (BYTES_PER_PIXEL[format] === undefined) return 'EINVAL:unknown format'
  return fitsLimits(width, height) ? null : 'EINVAL:invalid image dimensions'
}

/** Bytes that the bare pixels of a picture take while they are not packed. */
export const rawLength = ({ format, width, height }: KittyControl): number => width * height * (BYTES_PER_PIXEL[format] ?? 0)

/** Checks everything that can be checked before the picture is decoded. */
export function readUpload(control: KittyControl, bytes: Uint8Array<ArrayBuffer>): Outcome {
  const error = uploadRefusal(control)
  if (error !== null) return { error }
  const { width, height, compression } = control
  if (!isRaw(control)) {
    const file = readPictureFile(bytes)
    if (file === null) return { error: 'EBADPNG:not a picture this terminal can show' }
    return { source: { width: file.width, height: file.height, bytes: bytes.length, load: () => new Blob([bytes], { type: file.type }) } }
  }
  const length = rawLength(control)
  const toFile = (data: Uint8Array<ArrayBuffer>): Blob =>
    bitmapFile({ width, height, pixels: length === width * height * 3 ? withAlpha(data) : data.subarray(0, length) })
  if (compression === 'z') return { source: { width, height, bytes: bytes.length, load: async () => toFile(await inflate(bytes, length)) } }
  if (bytes.length < length) return { error: `ENODATA:insufficient image data: ${bytes.length} < ${length}` }
  return { source: { width, height, bytes: bytes.length, load: () => toFile(bytes.subarray(0, length)) } }
}

/** The part of a picture that a placement shows; null for all of it. */
export function cropOf({ x, y, cropWidth, cropHeight }: KittyControl, { width, height }: PixelSize): PixelRect | null {
  const left = Math.min(x, width - 1)
  const top = Math.min(y, height - 1)
  const rect = {
    x: left, y: top, width: Math.min(width - left, cropWidth === 0 ? width : cropWidth), height: Math.min(height - top, cropHeight === 0 ? height : cropHeight),
  }
  return rect.width === width && rect.height === height ? null : rect
}
