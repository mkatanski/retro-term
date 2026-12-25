const origins = new WeakMap<ImageBitmap, ImageBitmap>()

/** Remembers that `part` was cut out of `whole`. */
export function noteOrigin(part: ImageBitmap, whole: ImageBitmap): void {
  origins.set(part, originOf(whole))
}

/** The whole picture a part was cut from: what is left of a damaged picture keeps the exposure of the whole. */
export const originOf = (bitmap: ImageBitmap): ImageBitmap => origins.get(bitmap) ?? bitmap
