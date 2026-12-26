import { srgbToLinear, type LinearRgb, type Phosphor } from '../phosphor'
import { luminance } from '../text/color-space'
import { phosphorLight } from '../text/phosphor-light'

/**
 * How the light of one picture is laid over the few steps a tube can show. Works on lightness, the cube root of
 * luminance, where equal steps look equal. toDrive() has a twin in images.wgsl.
 */
export interface Tone {
  /** Lightness that stays dark, and lightness that is driven hardest. */
  readonly black: number
  readonly white: number
  /** Below 1 lifts the middle, above 1 lowers it. */
  readonly gamma: number
  /** Drive of the brightest parts, 0..1. */
  readonly peak: number
}

/** Brightnesses a picture is made of; dots mix the ones between. Also in images.wgsl. */
export const DITHER_STEPS = 12
/** Share of the first step that stays black: a few lonely dots look like a pattern, not like a shade. Also in images.wgsl. */
const FAINT = 0.25

const LEVELS = 256
/** Shares of the pixels that go completely dark and completely bright: shadows may drown, lamps may burn out. */
const DARK = 0.05
const DARKEST = 0.005
const BRIGHT = 0.01
/** An even dark sky may drown, but not the lower half of a ramp: this far above the darkest parts it ends. */
const DROWNED_RANGE = 0.1
/** A picture with this share of it transparent stands on the dark glass, so its own shadows must not become as dark. */
const LEAST_CUT_OUT = 0.1
/** A picture with less contrast than this is meant to be flat. */
const LEAST_RANGE = 0.35
/** Where the average of a picture should come out. */
const MIDDLE = 0.5
const GAMMA_RANGE = [0.7, 1.2] as const
/** Average drive from which on a picture is a lit page rather than a scene, and how far it is dimmed at most. */
const PAGE_FROM = 0.6
const PAGE_PEAK = 0.72

const NEUTRAL: Tone = { black: 0, white: 1, gamma: 1, peak: 1 }

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))

/** Twin of to_drive in images.wgsl. */
export function toDrive({ black, white, gamma, peak }: Tone, light: number): number {
  const drive = clamp((Math.cbrt(light) - black) / (white - black), 0, 1) ** gamma * peak
  return Math.max(0, Math.min(drive, (drive - FAINT / DITHER_STEPS) / (1 - FAINT)))
}

/** Chooses the exposure from a small copy of the picture: R, G, B, A per pixel, not premultiplied. */
export function fitTone(pixels: Uint8ClampedArray): Tone {
  const histogram = new Float64Array(LEVELS)
  let total = 0
  for (let at = 0; at + 3 < pixels.length; at += 4) {
    const [r = 0, g = 0, b = 0, alpha = 0] = pixels.subarray(at, at + 4)
    const lightness = Math.cbrt(luminance([srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255)]))
    const level = Math.min(LEVELS - 1, Math.round(lightness * (LEVELS - 1)))
    histogram[level] = (histogram[level] ?? 0) + alpha
    total += alpha
  }
  if (total === 0) return NEUTRAL

  const percentile = (share: number): number => {
    let seen = 0
    const level = histogram.findIndex((weight) => {
      seen += weight
      return seen > total * share
    })
    return (level < 0 ? LEVELS - 1 : level) / (LEVELS - 1)
  }
  const darkest = Math.min(percentile(DARK), percentile(DARKEST) + DROWNED_RANGE)
  const brightest = percentile(1 - BRIGHT)
  const missing = Math.max(0, LEAST_RANGE - (brightest - darkest))
  const opaque = clamp(1 - (1 - total / ((pixels.length / 4) * 255)) / LEAST_CUT_OUT, 0, 1)
  const black = darkest * (1 - missing) * opaque
  const white = Math.max(black + LEAST_RANGE, brightest)

  let sum = 0
  histogram.forEach((weight, level) => { sum += weight * clamp((level / (LEVELS - 1) - black) / (white - black), 0, 1) })
  const average = clamp(sum / total, 0.02, 0.98)
  const gamma = clamp(Math.log(MIDDLE) / Math.log(average), ...GAMMA_RANGE)
  const page = clamp((average - PAGE_FROM) / (1 - PAGE_FROM), 0, 1)
  // White paper has the brightness of a step, or it would be covered with dots.
  const peak = Math.round((1 - (1 - PAGE_PEAK) * page) * DITHER_STEPS) / DITHER_STEPS
  return { black, white, gamma, peak }
}

/** An exposure for two pictures that belong together. */
export const widest = (a: Tone, b: Tone): Tone => ({
  black: Math.min(a.black, b.black),
  white: Math.max(a.white, b.white),
  gamma: Math.abs(Math.log(a.gamma)) <= Math.abs(Math.log(b.gamma)) ? a.gamma : b.gamma,
  peak: Math.max(a.peak, b.peak),
})

/** Light at the hardest drive, on the way from text to hot. */
const HOT_SHARE = 0.25

/**
 * Light of the phosphor for drives from 0 to 1 at evenly spaced points. The bare raster glows, too: the steps are even
 * for the eye once its light is added, so the shadows of a picture do not drown in it.
 */
export function lightCurve(phosphor: Phosphor, points: number): LinearRgb[] {
  const raster = luminance(phosphor.rasterCentre)
  const from = Math.cbrt(raster)
  const brightest = luminance(phosphor.text) + (luminance(phosphor.hot) - luminance(phosphor.text)) * HOT_SHARE
  const to = Math.cbrt(raster + brightest)
  return Array.from({ length: points }, (_, index) =>
    phosphorLight(phosphor, Math.max(0, (from + ((to - from) * index) / (points - 1)) ** 3 - raster)))
}
