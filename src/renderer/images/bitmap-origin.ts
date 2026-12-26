const origins = new WeakMap<ImageBitmap, ImageBitmap>()

/** Remembers that `frame` belongs to the film that begins with `first`. */
export function noteOrigin(frame: ImageBitmap, first: ImageBitmap): void {
  origins.set(frame, first)
}

/** The first picture of the film, or the picture itself: all frames have the same exposure. */
export const originOf = (bitmap: ImageBitmap): ImageBitmap => origins.get(bitmap) ?? bitmap
