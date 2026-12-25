import type { PhosphorId } from '@shared/settings'
import { hexToLinear, PHOSPHORS, type LinearRgb } from '../phosphor'
import { luminance } from '../text/color-space'
import { decayLight } from './crt-math'

/**
 * A screen of two phosphors on top of each other. The beam strikes a fast blue-white one, and the light of that
 * charges a slow yellow-green one underneath: a hard flash, a quick drop, then a long glow of another colour.
 */
export interface TwoLayers {
  /** Colour of the first layer alone. */
  readonly struck: LinearRgb
  /** Luminance above which light can only come from a fresh character, and where it is all of the first layer. */
  readonly struckFrom: number
  readonly struckFull: number
  /** Seconds per channel; how fast the light falls to what the slow layer holds. */
  readonly drop: LinearRgb
  /** Most that the slow layer holds. From here on Phosphor.decay applies. */
  readonly held: LinearRgb
  /** Replaces TAIL_KNEE: the slow layer is slow enough without a long tail. */
  readonly knee: number
}

const HOT = luminance(PHOSPHORS.p7.hot)

export const TWO_LAYERS: Readonly<Partial<Record<PhosphorId, TwoLayers>>> = {
  p7: {
    struck: hexToLinear(0xcfe2ff),
    struckFrom: HOT * 1.001,
    struckFull: HOT * 1.35,
    drop: [0.024, 0.024, 0.014],
    held: [0.105, 0.18, 0.004],
    knee: 0.006,
  },
}

/** Light of a character that was just written. The WGSL twin is `strike_light` in phosphor.wgsl. */
export function strikeLight(light: LinearRgb, { struck, struckFrom, struckFull }: TwoLayers): LinearRgb {
  const level = luminance(light)
  const x = Math.min(1, Math.max(0, (level - struckFrom) / (struckFull - struckFrom)))
  if (x === 0) return light
  const share = x * x * (3 - 2 * x)
  const gain = level / luminance(struck)
  const mix = (from: number, to: number): number => from + (to * gain - from) * share
  return [mix(light[0], struck[0]), mix(light[1], struck[1]), mix(light[2], struck[2])]
}

/** Light left after `dt` seconds, like decayLight. The WGSL twin is `decay_layers` in phosphor.wgsl. */
export function decayLayers(light: LinearRgb, dt: number, tau: LinearRgb, { drop, held, knee }: TwoLayers): LinearRgb {
  const channel = (value: number, limit: number, fast: number, slow: number): number => {
    if (slow <= 0) return 0
    const timeToHeld = fast * Math.log(Math.max(value, limit) / limit)
    if (dt < timeToHeld) return value * Math.exp(-dt / fast)
    return decayLight(Math.min(value, limit), dt - timeToHeld, slow, knee)
  }
  return [
    channel(light[0], held[0], drop[0], tau[0]),
    channel(light[1], held[1], drop[1], tau[1]),
    channel(light[2], held[2], drop[2], tau[2]),
  ]
}
