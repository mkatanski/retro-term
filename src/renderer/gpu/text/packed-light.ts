import type { LinearRgb } from '../phosphor'

const MANTISSA_BITS = 9
const MANTISSAS = 1 << MANTISSA_BITS
const EXPONENT_BIAS = 15
const EXPONENT_SHIFT = 3 * MANTISSA_BITS
/** The brightest light that fits. */
const BRIGHTEST = 65408

/**
 * Light in 32 bits, the way of the texture format rgb9e5ufloat: 9 bits for each channel and an exponent for all of
 * them. Twin of unpack_light in text.wgsl.
 */
export function packLight([r, g, b]: LinearRgb): number {
  const strongest = Math.min(BRIGHTEST, Math.max(r, g, b))
  if (!(strongest > 0)) return 0
  let exponent = Math.max(0, Math.floor(Math.log2(strongest)) + 1 + EXPONENT_BIAS)
  // The strongest channel may be rounded up to one bit more.
  if (Math.round(strongest / stepOf(exponent)) === MANTISSAS) exponent += 1
  const mantissa = (channel: number): number => Math.round(Math.min(BRIGHTEST, Math.max(0, channel)) / stepOf(exponent))
  return (mantissa(r) | (mantissa(g) << MANTISSA_BITS) | (mantissa(b) << (2 * MANTISSA_BITS)) | (exponent << EXPONENT_SHIFT)) >>> 0
}

export function unpackLight(packed: number): LinearRgb {
  const step = stepOf(packed >>> EXPONENT_SHIFT)
  const channel = (index: number): number => ((packed >>> (index * MANTISSA_BITS)) & (MANTISSAS - 1)) * step
  return [channel(0), channel(1), channel(2)]
}

const stepOf = (exponent: number): number => 2 ** (exponent - EXPONENT_BIAS - MANTISSA_BITS)
