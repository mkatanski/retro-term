import type { Size } from '../../chassis/layout'

/** Linear-light RGB triple. */
export type Rgb = readonly [number, number, number]

/**
 * Below this level (relative to nominal text brightness) the afterglow stops being exponential
 * and fades as 1/t, the way real phosphors do: a faint tail that lingers after the bright part is gone.
 */
export const TAIL_KNEE = 0.03

/** Afterglow weaker than this is dropped, so a still picture ends up exactly equal to its text. */
export const AFTERGLOW_CUTOFF = 0.002

/**
 * Light left after `dt` seconds from a phosphor that glowed at `value` and is no longer excited.
 * Exact solution of the decay law, so any split of `dt` into frames gives the same result.
 * The WGSL twin is `decay_light` in phosphor.wgsl.
 */
export function decayLight(value: number, dt: number, tau: number, knee: number = TAIL_KNEE): number {
  if (tau <= 0) return 0
  const timeToKnee = tau * Math.log(Math.max(value, knee) / knee)
  let result: number
  if (dt < timeToKnee) {
    result = value * Math.exp(-dt / tau)
  } else {
    const start = Math.min(value, knee)
    result = start / (1 + ((dt - timeToKnee) * start) / (knee * tau))
  }
  return result < AFTERGLOW_CUTOFF ? 0 : result
}

const MAX_BLOOM_LEVELS = 8
const MIN_BLOOM_SIDE = 16

/** Sizes of the bloom chain, each half of the one before; the first is half of the source. */
export function bloomMipSizes(source: Size): Size[] {
  const half = (size: Size): Size => ({ width: Math.max(1, Math.ceil(size.width / 2)), height: Math.max(1, Math.ceil(size.height / 2)) })
  const sizes = [half(source)]
  for (;;) {
    const next = half(sizes.at(-1) ?? source)
    const tooSmall = Math.min(next.width, next.height) < MIN_BLOOM_SIDE
    if (sizes.length >= MAX_BLOOM_LEVELS || (tooSmall && sizes.length >= 2)) return sizes
    sizes.push(next)
  }
}

/**
 * Share of each bloom level in the halo when one texel of level 0 is one point (2 device px at 2x).
 * The first levels are the tight halo that hugs the strokes, the last ones the wide veil over the glass.
 */
export const BLOOM_WEIGHTS: readonly number[] = [0.42, 0.26, 0.12, 0.06, 0.05, 0.04, 0.03, 0.02]

/** Weights for a chain of `count` levels at this pixel ratio, so the halo keeps its size in points. */
export function bloomWeights(count: number, dpr: number): number[] {
  const texelPoints = 2 / Math.max(dpr, 0.25)
  const shift = Math.round(Math.log2(texelPoints))
  return Array.from({ length: count }, (_, level) => BLOOM_WEIGHTS[level + shift] ?? 0)
}

/**
 * The bloom chain is combined bottom-up as `result[i] = f[i] * upsampled(result[i + 1]) + (1 - f[i]) * level[i]`.
 * Returns the factors `f` that give every level the wanted share; shares are normalised to a sum of 1.
 */
export function lerpFactors(weights: readonly number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const factors: number[] = []
  let remaining = 1
  for (const weight of weights.slice(0, -1)) {
    const share = total > 0 ? weight / total : 0
    const factor = remaining > 1e-9 ? Math.min(1, Math.max(0, 1 - share / remaining)) : 0
    factors.push(factor)
    remaining *= factor
  }
  return factors
}

const SCANLINE_POINTS = 4

/** Scanline period in whole device px, so the lines can never beat against the pixel grid. */
export function scanlinePeriod(dpr: number): number {
  return Math.max(2, Math.round(SCANLINE_POINTS * dpr))
}

/** Dark lines end up at (1 - d) / (1 + d) = 0.61 of the bright ones, as in the reference. */
export const SCANLINE_DEPTH = 0.24

const fract = (x: number): number => x - Math.floor(x)

/** Integral of a square wave that is +1 for a quarter period either side of 0 and -1 elsewhere. */
const triangle = (x: number): number => 0.5 - Math.abs(fract(x + 0.25) - 0.5)

/**
 * Brightness of the raster at `phase` (in scanline periods; 0 is the middle of a bright line),
 * averaged over a pixel that is `width` periods high. Mean 1, so scanlines never change the exposure.
 * The WGSL twin is `scanline_profile` in composite.wgsl.
 */
export function scanlineProfile(phase: number, width: number, depth: number): number {
  if (width <= 0) return 1 + depth * (fract(phase + 0.25) < 0.5 ? 1 : -1)
  return 1 + (depth * (triangle(phase + width / 2) - triangle(phase - width / 2))) / width
}

/** Where the highlight roll-off starts, as a share of display white. */
const TONE_KNEE = 0.85

/**
 * Gentle highlight roll-off: identity up to the knee, then an exponential shoulder that approaches
 * `white` (1 on SDR, the display's headroom on HDR) but never clips flat.
 * The WGSL twin is `tone_curve` in composite.wgsl.
 */
export function toneCurve(x: number, white: number): number {
  const knee = TONE_KNEE * white
  if (x <= knee) return x
  const range = white - knee
  return knee + range * (1 - Math.exp(-(x - knee) / range))
}

/** Applies the tone curve to the brightest channel and scales the others with it, which keeps the hue. */
export function toneMap(color: Rgb, white: number): Rgb {
  const peak = Math.max(color[0], color[1], color[2])
  if (peak <= 0) return color
  const scale = toneCurve(peak, white) / peak
  return scale === 1 ? color : [color[0] * scale, color[1] * scale, color[2] * scale]
}

/** sRGB transfer function, continued above 1 for extended-range canvases. */
export function srgbEncode(x: number): number {
  return x <= 0.0031308 ? 12.92 * Math.max(x, 0) : 1.055 * x ** (1 / 2.4) - 0.055
}

const DEFAULT_BRIGHTNESS = 0.65
const BRIGHTNESS_STOPS = 2.2

/** Beam current for the BRIGHTNESS knob: 1 at the default, about a third at 0. */
export function brightnessGain(knob: number): number {
  return 2 ** ((knob - DEFAULT_BRIGHTNESS) * BRIGHTNESS_STOPS)
}

const GLOW_FLOOR = 0.06
const GLOW_RANGE = 5
/** Steep, so the default in the middle of the knob keeps the halo tight, as in the reference. */
const GLOW_CURVE = 4

/** How much of the bloom the glass adds for the GLOW knob at an effect level of 0, 0.5 or 1. */
export function glowGain(knob: number, effects: number): number {
  return effects * (GLOW_FLOOR + GLOW_RANGE * knob ** GLOW_CURVE)
}

const SUBTLE_INTERFERENCE = 0.3

/** INTERFERENCE knob after the effect level: all of it in full, 30 % in subtle, none in off. */
export function effectiveInterference(knob: number, effects: number): number {
  if (effects <= 0) return 0
  if (effects <= 0.5) return knob * SUBTLE_INTERFERENCE * (effects / 0.5)
  return knob * (SUBTLE_INTERFERENCE + (1 - SUBTLE_INTERFERENCE) * ((effects - 0.5) / 0.5))
}

/** Largest horizontal shake of a line, in points, for an effective interference of 0..1. */
export function jitterPoints(interference: number): number {
  return 0.3 * interference + 2 * interference * interference
}

/** Peak snow as a share of nominal text brightness; `extra` is SignalState.noise. */
export function noiseAmplitude(interference: number, extra: number): number {
  return 0.3 * interference ** 3 + 0.5 * extra
}
