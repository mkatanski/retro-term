// What has happened becomes lines of the radio. The radio only listens: nothing that is said changes the watch.
import { dice, pick } from '../harbour/dice.mjs'
import { REMARKS, SPEEDS } from '../harbour/rules.mjs'
import { threeDigits } from '../harbour/ways.mjs'
import { MANNERS, NEWS, SEES_NOTHING } from './voices.mjs'

/** Before anything was said. `said` are the remarks of this watch, `last` is the sweep of the latest. */
export const SILENT = { lines: [], said: [], last: 0 }

const fill = (line, values) => line.replaceAll(/\{(\w+)\}/g, (_all, name) => values[name])
const mannerOf = (seed, { name }) => pick(dice(seed, 'manner', name), Object.values(MANNERS))

function answer({ seed, sweep }, { ship, course, speed }) {
  const { answers } = mannerOf(seed, ship)
  const SPEED = SPEEDS[speed]
  const lines = course === undefined ? answers.speed[SPEED] : speed === undefined ? answers.course : answers.both
  return `${ship.letter}: ${fill(pick(dice(seed, 'answer', sweep, ship.letter), lines), { COURSE: threeDigits(course), SPEED })}`
}

/** What is said of an event; undefined for those that are only to be seen. */
function tell(world, event) {
  const { type, ship, ships = [], names = [], stopped, aground } = event
  const values = { NAME: ship?.name ?? names[0], TO: threeDigits(ship?.to ?? 0), SHIPS: ships.join(' AND '), COUNT: stopped }
  if (type === 'order') return answer(world, event)
  if (type === 'nothing') return `${ship.letter}: ${SEES_NOTHING}`
  if (type === 'handled') return fill(ship.to === null ? NEWS.in : NEWS.out, values)
  if (type === 'incident') return fill(aground ? NEWS.aground : NEWS.collision, values)
  if (type === 'horn') return fill(stopped === 1 ? NEWS.hornForOne : NEWS.horn, values)
  return NEWS[type] && fill(NEWS[type], values)
}

/** Now and then, when it is quiet, a ship says something of its own. */
function remark(radio, world) {
  const roll = dice(world.seed, 'remark', world.sweep)
  if (world.over || world.warnings.length > 0 || world.ships.length === 0) return undefined
  if (world.sweep - radio.last < REMARKS.pause || roll() > REMARKS.chance) return undefined
  const ship = pick(roll, world.ships)
  const fresh = mannerOf(world.seed, ship).remarks.filter((one) => !radio.said.includes(one))
  return fresh.length > 0 ? { ship, text: pick(roll, fresh) } : undefined
}

/** The radio after a sweep: the world as it is now, and what has happened on the way there. */
export function listen(radio, world, events) {
  const told = events.map((event) => tell(world, event)).filter((text) => text !== undefined)
  const own = told.length === 0 ? remark(radio, world) : undefined
  const heard = own ? [`${own.ship.letter}: ${own.text}`] : told
  return {
    lines: [...radio.lines, ...heard.map((text) => ({ sweep: world.sweep, text }))],
    said: own ? [...radio.said, own.text] : radio.said,
    last: own ? world.sweep : radio.last,
  }
}
