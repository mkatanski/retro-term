// The echo without a name. It sails on its own, and nothing can happen to it or by it.
import { between, dice, whole } from './dice.mjs'
import { ECHO, RIM, SLOW } from './rules.mjs'
import { move } from './ships.mjs'
import { at, distance } from './ways.mjs'

/** Whether it is on the radar. */
export const hasEcho = ({ echo, sweep: now }) => echo !== null && now >= echo.from && now <= echo.until

/** When and where it will come in this watch, and on which course. */
export function placeEcho(seed) {
  const roll = dice(seed, 'echo')
  const from = whole(roll, ECHO.from)
  const degrees = roll() * 360
  const aside = Math.asin(between(roll, ECHO.past) / RIM) * (180 / Math.PI)
  const course = degrees + 180 + (roll() < 0.5 ? -aside : aside)
  return { ...at(degrees, RIM), course, from, until: from + whole(roll, ECHO.stays) - 1, isSeen: false }
}

/** One sweep of it. The first ship close to it says that nothing is there. */
export function drift(world) {
  if (!hasEcho(world)) return { world, events: [] }
  const echo = world.sweep === world.echo.from ? world.echo : move({ ...world.echo, speed: SLOW })
  const witness = echo.isSeen ? undefined : world.ships.find((ship) => distance(ship, echo) < ECHO.sight)
  if (witness === undefined) return { world: { ...world, echo }, events: [] }
  return { world: { ...world, echo: { ...echo, isSeen: true } }, events: [{ type: 'nothing', ship: witness }] }
}
