import type { Settings } from '@shared/settings'
import { PHOSPHORS, type LinearRgb } from '../phosphor'
import { decayLight } from './crt-math'
import { decayLayers, TWO_LAYERS } from './two-layers'

/** Of the afterglow of a tube, by the level of the effects. */
export const AFTERGLOW_AMOUNT = { off: 0, subtle: 0.5, full: 1 } as const

export type Tube = Pick<Settings, 'phosphor' | 'effects'>

const scaled = ([r, g, b]: LinearRgb, amount: number): LinearRgb => [r * amount, g * amount, b * amount]

/** Seconds per channel until the light is down to 1/e; 0 where nothing glows on. */
export const decayOf = ({ phosphor, effects }: Tube): LinearRgb => scaled(PHOSPHORS[phosphor].decay, AFTERGLOW_AMOUNT[effects])

/** What phosphor.wgsl leaves of a light after so many seconds. */
export function afterglow(light: LinearRgb, seconds: number, tube: Tube): LinearRgb {
  const tau = decayOf(tube)
  const layers = TWO_LAYERS[tube.phosphor]
  if (layers !== undefined) return decayLayers(light, seconds, tau, { ...layers, drop: scaled(layers.drop, AFTERGLOW_AMOUNT[tube.effects]) })
  return [decayLight(light[0], seconds, tau[0]), decayLight(light[1], seconds, tau[1]), decayLight(light[2], seconds, tau[2])]
}
