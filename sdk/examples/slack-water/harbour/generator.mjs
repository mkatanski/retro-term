// The generator of the station. It carries every ship on the radar, and the horn most of all.
import { GENERATOR } from './rules.mjs'

/** How hard it works, in percent. `heat` is what is left of the horn. */
export const generator = ({ ships, heat }) => GENERATOR.idle + GENERATOR.ship * ships.length + heat

export const hornReady = (world) => generator(world) < GENERATOR.ready

/** What is left of the horn a sweep later. */
export const coolDown = (heat, isHorn) => Math.max(0, heat - GENERATOR.falls) + (isHorn ? GENERATOR.horn : 0)
