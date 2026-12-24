import type { EffectLevel, Settings } from '@shared/settings'
import type { SignalState } from '../../contracts/signal'
import { PHOSPHORS } from '../phosphor'
import { SCANLINE_DEPTH, brightnessGain, effectiveInterference, glowGain, jitterPoints, noiseAmplitude, scanlinePeriod } from './crt-math'

/** What the composite pass needs to know about the display, besides the frame uniforms. */
export interface CompositeEnvironment {
  readonly dpr: number
  /** Brightest value the display shows, in units of SDR white: 1 on SDR, more on HDR. */
  readonly headroom: number
  /** `prefers-reduced-motion`: stops the rolling hum bar and makes power on and off plain fades. */
  readonly reducedMotion: boolean
}

/** Fields of the `Crt` struct in composite.wgsl, in order. */
export const COMPOSITE_FIELDS = [
  'beam_gain',
  'glow_gain',
  'scan_period',
  'scan_depth',
  'jitter_px',
  'noise',
  'white',
  'hum',
  'chroma_px',
  'grille',
  'shape',
  'tear',
  'roll',
  'deflection',
] as const

export const COMPOSITE_FLOATS = 16

const EFFECT_AMOUNT: Readonly<Record<EffectLevel, number>> = { off: 0, subtle: 0.5, full: 1 }

/** Brightness added by the rolling hum bar (CRT-07 allows 5 %). */
const HUM_BAR = 0.04
/** Colour misregistration in the corners, in points. */
const CHROMA_POINTS = 0.45
const GRILLE_DEPTH = 0.16

/** Turns knobs, effect level and signal state into the numbers the composite shader works with. */
export function packCompositeParams(target: Float32Array, settings: Settings, signal: SignalState, environment: CompositeEnvironment): void {
  const amount = EFFECT_AMOUNT[settings.effects]
  const on = amount > 0
  const interference = effectiveInterference(settings.interference, amount)
  const values: Readonly<Record<(typeof COMPOSITE_FIELDS)[number], number>> = {
    beam_gain: brightnessGain(settings.brightness),
    glow_gain: glowGain(settings.glow, amount),
    scan_period: scanlinePeriod(environment.dpr),
    scan_depth: SCANLINE_DEPTH * amount,
    jitter_px: jitterPoints(interference) * environment.dpr,
    noise: on ? noiseAmplitude(interference, signal.noise) : 0,
    white: Math.max(1, environment.headroom),
    hum: settings.effects === 'full' && !environment.reducedMotion ? HUM_BAR : 0,
    chroma_px: CHROMA_POINTS * environment.dpr * amount,
    grille: PHOSPHORS[settings.phosphor].monochrome ? 0 : GRILLE_DEPTH * amount,
    shape: amount,
    tear: on ? signal.glitch : 0,
    roll: on ? signal.roll : 0,
    deflection: on && !environment.reducedMotion ? 1 : 0,
  }
  target.fill(0)
  COMPOSITE_FIELDS.forEach((field, index) => {
    target[index] = values[field]
  })
}
