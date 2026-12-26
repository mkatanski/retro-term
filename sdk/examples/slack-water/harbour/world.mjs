// A watch, sweep by sweep: a world and orders go in, another world and what has happened come out.
// It knows neither the clock nor the player. Whoever shows the game lives on these worlds and events.
import { between, dice } from './dice.mjs'
import { drift, placeEcho } from './echo.mjs'
import { RELIEVED, SHOALS, WATCH } from './rules.mjs'
import { sail } from './sail.mjs'
import { NOTHING_YET } from './tally.mjs'
import { bringTraffic, firstShips } from './traffic.mjs'
import { forecast } from './warnings.mjs'
import { at, isClear } from './ways.mjs'

function placeShoals(seed) {
  const roll = dice(seed, 'shoals')
  const shoals = []
  while (shoals.length < SHOALS.count) {
    const place = { ...at(roll() * 360, between(roll, [SHOALS.from, SHOALS.to])), radius: between(roll, SHOALS.radius) }
    if (isClear(place, shoals, SHOALS.apart)) shoals.push(place)
  }
  return shoals
}

export function createWatch(seed) {
  const empty = {
    seed,
    sweep: 0,
    /** Each `{ letter, name, to, x, y, course, speed, wanted: { course, speed }, since }`. `to` is a bearing, or null for the mouth. */
    ships: [],
    shoals: placeShoals(seed),
    echo: placeEcho(seed),
    /** The near misses that are not over yet, by the letters of the two, and how close they came. */
    near: {},
    /** Percent of the generator that are left of the horn. */
    heat: 0,
    warnings: [],
    tally: NOTHING_YET,
    /** 'DONE' or 'RELIEVED' when the watch has ended. */
    over: null,
  }
  const world = firstShips(empty)
  return { ...world, warnings: forecast(world) }
}

const nameOf = ({ kind, ships }) => `${kind} ${ships.join(' ')}`

function isOver({ tally, sweep: now }) {
  if (tally.incidents.length >= RELIEVED) return 'RELIEVED'
  return now >= WATCH ? 'DONE' : null
}

/**
 * One sweep. `orders` has what each ship is told, by its letter: `{ K: { course, speed }, '*': {}, horn: true }`.
 * The events, each with its `type`, in the order in which they are given:
 *
 *   order     ship, course, speed: a ship has got its order
 *   silence   the echo without a name was told something
 *   horn      stopped: how many ships it has stopped
 *   incident  ships, names, aground: two have collided, or one is on a shoal
 *   near      ships, miles: a near miss
 *   handled   ship: it is where it wanted to go
 *   strayed   ship: it has left the radar somewhere else
 *   nothing   ship: it sees nothing where the echo is
 *   contact   ship: a new one, which wants to come in
 *   leaving   ship: a new one, which has cast off
 *   warning   kind, ships, in, miles, aground: what will happen in so many sweeps; only when it is new
 *   end       over
 */
export function sweep(world, orders = {}) {
  if (world.over) return { world, events: [] }
  const sailed = sail(world, orders)
  const over = isOver(sailed.world)
  if (over) return { world: { ...sailed.world, warnings: [], over }, events: [...sailed.events, { type: 'end', over }] }

  const drifted = drift(sailed.world)
  const joined = bringTraffic(drifted.world)
  const warnings = forecast(joined.world)
  const known = world.warnings.map(nameOf)
  const news = warnings.filter((warning) => !known.includes(nameOf(warning))).map((warning) => ({ type: 'warning', ...warning }))
  return { world: { ...joined.world, warnings }, events: [...sailed.events, ...drifted.events, ...joined.events, ...news] }
}
