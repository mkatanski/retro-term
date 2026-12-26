// How do I use the monitor itself as an instrument?
//
// Hold its values and its lamps, and draw a dial where it has none. Who only wants a mood holds little: the brightness, the
// size of the text and all that belongs to the eyes and ears of the user are left alone.
import { generator } from '../harbour/generator.mjs'

/** Values for `monitor.set`. Null gives one back to the user, as with two of them while there is no watch on the screen. */
export function valuesFor({ world, cover }) {
  const isWatch = cover === null
  return {
    // An old radar: what is new is bluish, and leaves a trail of yellow and green.
    phosphor: 'p7',
    // The picture sags as the generator works harder.
    load: isWatch ? Math.min(1, generator(world) / 100) : null,
    // Never: the idle screen would take the radar away from somebody who only watches.
    idleMinutes: isWatch ? 0 : null,
  }
}

/** The red lamp, for `lamps.set`. Off is 0 and not null, or it would show whether the last command of the shell has failed. */
export const lampsFor = ({ world, cover }) => ({ fault: cover === null && world.warnings.length > 0 ? 1 : 0 })

/** The generator as a dial, over the bar that the text has for it. */
export function dialScene({ world }, area) {
  const percent = generator(world)
  return {
    area,
    opaque: true,
    elements: [
      { type: 'text', id: 'name', at: [0, 1], text: 'GENERATOR' },
      { type: 'text', id: 'percent', at: [10, 1], text: `${String(percent).padStart(3)} %` },
      // Without `view` a position counts cells, and a radius counts rows.
      { type: 'gauge', id: 'dial', center: [25, 2.3], radius: 2, min: 0, max: 100, value: percent },
    ],
  }
}
