import { hexToLinear, type LinearRgb, type Phosphor } from '../phosphor'
import { luminance, oklchToLinear, toOklch, withLuminance, type Oklch } from './color-space'

/** How a source colour colours the light of a phosphor. */
export interface Tint {
  /** Degrees added to the hue. */
  readonly turn: number
  readonly chroma: number
}

const NEUTRAL: Tint = { turn: 0, chroma: 1 }
/** COLOR-02 allows 20 degrees; the rest is margin for clipping at the edge of sRGB. */
const MAX_TURN = 16
const SOURCE_TURN = 14
/** OKLCH hue counted as warmest. Chosen so that no two of the ANSI hues get the same tint. */
const WARM_HUE = 20
const FULL_CHROMA = 0.12

/** Warm colours pull the phosphor to its red side, cold ones away from it; greys make it paler. */
export function sourceTint(color: number): Tint {
  const { chroma, hue } = toOklch(hexToLinear(color))
  const saturation = Math.min(1, chroma / FULL_CHROMA)
  const warmth = Math.cos(((hue - WARM_HUE) * Math.PI) / 180)
  return { turn: -SOURCE_TURN * warmth * saturation, chroma: 0.75 + 0.35 * saturation }
}

const mix = (from: Oklch, to: Oklch, amount: number): Oklch => ({
  lightness: from.lightness + (to.lightness - from.lightness) * amount,
  chroma: from.chroma + (to.chroma - from.chroma) * amount,
  hue: from.hue + (to.hue - from.hue) * amount,
})

/** Colour of the phosphor when driven to a luminance: dim, text and hot are points on one curve. */
function driven(phosphor: Phosphor, level: number): Oklch {
  const points = [phosphor.dim, phosphor.text, phosphor.hot].map((color) => ({ color: toOklch(color), drive: Math.cbrt(luminance(color)) }))
  const drive = Math.cbrt(level)
  const above = points.findIndex((point) => point.drive >= drive)
  const upper = points[above] ?? points.at(-1)
  const lower = points[above - 1] ?? upper
  if (upper === undefined || lower === undefined) return toOklch(phosphor.text)
  return upper === lower ? upper.color : mix(lower.color, upper.color, (drive - lower.drive) / (upper.drive - lower.drive))
}

/** Light of the phosphor at the given luminance. Its hue never leaves the neighbourhood of the text colour. */
export function phosphorLight(phosphor: Phosphor, level: number, tint: Tint = NEUTRAL): LinearRgb {
  if (level <= 0) return [0, 0, 0]
  const textHue = toOklch(phosphor.text).hue
  const base = driven(phosphor, level)
  const turn = Math.min(MAX_TURN, Math.max(-MAX_TURN, base.hue + tint.turn - textHue))
  return withLuminance(oklchToLinear({ lightness: base.lightness, chroma: base.chroma * tint.chroma, hue: textHue + turn }), level)
}
