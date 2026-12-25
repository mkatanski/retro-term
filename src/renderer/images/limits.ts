/** Largest picture that is shown at all, in pixels each way (IMG-05). */
export const MAX_SIDE = 4096
/** Largest picture as it is sent, before decoding (IMG-05). */
export const MAX_ENCODED_BYTES = 32 * 1024 * 1024
/** The same in characters of base64. */
export const MAX_BASE64_CHARACTERS = Math.ceil(MAX_ENCODED_BYTES / 3) * 4

export const fitsLimits = (width: number, height: number): boolean =>
  width >= 1 && height >= 1 && width <= MAX_SIDE && height <= MAX_SIDE
