import type { EffectLevel, Settings } from '@shared/settings'
import type { SignalState } from '../../contracts/signal'
import { PHOSPHORS } from '../phosphor'
import { ghostGain } from './burn-in'
import { SCANLINE_DEPTH, brightnessGain, effectiveInterference, glowGain, jitterPoints, noiseAmplitude, scanlinePeriod } from './crt-math'

/** What the composite pass needs to know about the display, besides the frame uniforms. */
export interface CompositeEnvironment {
  readonly dpr: number
  /** Brightest value the display shows, in units of SDR white: 1 on SDR, more on HDR. */
  readonly headroom: number
  /** `prefers-reduced-motion`: stops the rolling hum bar and makes power on and off plain fades. */
  readonly reducedMotion: boolean
  /** Where the window lies on its display, -1..1 each way. */
  readonly place: { readonly x: number; readonly y: number }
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
  'ghost',
  'coil',
  'dip',
  'dirt',
  'slide_x',
  'slide_y',
] as const

export const COMPOSITE_FLOATS = 20

const EFFECT_AMOUNT: Readonly<Record<EffectLevel, number>> = { off: 0, subtle: 0.5, full: 1 }

/** Brightness added by the rolling hum bar (CRT-07 allows 5 %). */
const HUM_BAR = 0.04
/** Colour misregistration in the corners, in points. */
const CHROMA_POINTS = 0.45
const GRILLE_DEPTH = 0.16
/** Light the picture loses under full load (LOAD-02), and when the degauss coil draws its first current. */
const LOAD_DIP = 0.03
const COIL_DIP = 0.4
/** Lifts the lower half of the GLASS setting: the most dirt that text can bear (GLASS-01) is hard to see at 40 % of it. */
const DIRT_CURVE = 0.5
/** How far the reflection moves when the window goes from the middle of the display to its edge, in glass widths. */
const SLIDE = { x: 0.026, y: 0.014 } as const
/** Dirt from which on the reflection moves all the way: at 0 it must stand still, and it should not jump there. */
const SLIDE_FROM = 0.1

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))

/** Turns knobs, effect level and signal state into the numbers the composite shader works with. */
export function packCompositeParams(target: Float32Array, settings: Settings, signal: SignalState, environment: CompositeEnvironment): void {
  const amount = EFFECT_AMOUNT[settings.effects]
  const on = amount > 0
  const interference = effectiveInterference(settings.interference, amount)
  const moves = on && !environment.reducedMotion
  const dirt = settings.glass ** DIRT_CURVE * amount
  const slide = moves ? clamp(dirt / SLIDE_FROM, 0, 1) : 0
  const values: Readonly<Record<(typeof COMPOSITE_FIELDS)[number], number>> = {
    beam_gain: brightnessGain(settings.brightness) * (1 - LOAD_DIP * signal.load * amount),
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
    deflection: moves ? 1 : 0,
    ghost: ghostGain(settings.phosphor, settings.burnIn, amount),
    coil: moves ? signal.degauss * amount : 0,
    dip: COIL_DIP * signal.degauss,
    dirt,
    slide_x: 0 - SLIDE.x * slide * clamp(environment.place.x, -1, 1),
    slide_y: 0 - SLIDE.y * slide * clamp(environment.place.y, -1, 1),
  }
  target.fill(0)
  COMPOSITE_FIELDS.forEach((field, index) => {
    target[index] = values[field]
  })
}
