import type { LinearRgb } from '../phosphor'

/** OKLab in polar form. */
export interface Oklch {
  readonly lightness: number
  readonly chroma: number
  /** Degrees, 0..360. */
  readonly hue: number
}

type Lab = readonly [number, number, number]

const DEGREES = 180 / Math.PI

/** Relative luminance as WCAG defines it. */
export const luminance = ([r, g, b]: LinearRgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b

export function contrastRatio(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function toOklab([r, g, b]: LinearRgb): Lab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

export function toOklch(color: LinearRgb): Oklch {
  const [lightness, a, b] = toOklab(color)
  return { lightness, chroma: Math.hypot(a, b), hue: (Math.atan2(b, a) * DEGREES + 360) % 360 }
}

/** Colours outside sRGB are clipped at zero, so the result is always light that exists. */
export function oklchToLinear({ lightness, chroma, hue }: Oklch): LinearRgb {
  const a = chroma * Math.cos(hue / DEGREES)
  const b = chroma * Math.sin(hue / DEGREES)
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    Math.max(0, 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    Math.max(0, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    Math.max(0, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}

export const scaleLight = ([r, g, b]: LinearRgb, factor: number): LinearRgb => [r * factor, g * factor, b * factor]

/** Same hue at the given luminance (at most 1). Mixes in white where a channel would exceed full scale. */
export function withLuminance(color: LinearRgb, target: number): LinearRgb {
  const current = luminance(color)
  if (current <= 0) return [target, target, target]
  const scaled = scaleLight(color, target / current)
  const peak = Math.max(...scaled)
  if (peak <= 1 || peak <= target) return scaled
  const keep = Math.max(0, 1 - target) / (peak - target)
  const mix = (channel: number): number => target + (channel - target) * keep
  return [mix(scaled[0]), mix(scaled[1]), mix(scaled[2])]
}

export function labDistance(a: LinearRgb, b: LinearRgb): number {
  const [l1, a1, b1] = toOklab(a)
  const [l2, a2, b2] = toOklab(b)
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2)
}
