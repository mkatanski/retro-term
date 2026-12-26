// Who comes, when and where: the first ships of a watch, and one more every few sweeps.
import { dice, between, pick, whole } from './dice.mjs'
import { NAMES } from './names.mjs'
import { HALF, HOUR, LAST_CALL, RIM, TRAFFIC, WATCH } from './rules.mjs'
import { at, distance, isClear } from './ways.mjs'

const STATION = { x: 0, y: 0 }

/** Adds a ship to the world, under a name that is free. `right` is the course it should have, `to` its bearing or null for the mouth. */
function join(world, roll, place, right, to) {
  const { names } = world.tally
  const fresh = NAMES.filter((one) => names.every((used) => used[0] !== one[0]))
  const free = NAMES.filter((one) => !names.includes(one) && world.ships.every(({ letter }) => letter !== one[0]))
  const name = pick(roll, fresh.length > 0 ? fresh : free)
  const course = (Math.round(right + between(roll, [-TRAFFIC.astray, TRAFFIC.astray])) + 360) % 360
  const ship = { letter: name[0], name, to, ...place, course, speed: HALF, wanted: { course, speed: HALF }, since: world.sweep }
  return { ...world, ships: [...world.ships, ship], tally: { ...world.tally, names: [...names, name] } }
}

/** A ship that wants to come in, so many miles out, where there is room; undefined if none is found. */
function arrive(world, roll, miles) {
  for (let tries = 0; tries < 200; tries += 1) {
    const degrees = roll() * 360
    const place = at(degrees, miles)
    const isSafe = world.shoals.every((shoal) => distance(place, shoal) >= shoal.radius + TRAFFIC.roomAtShoal)
    if (isSafe && isClear(place, world.ships, TRAFFIC.roomAtRim)) return join(world, roll, place, degrees + 180, null)
  }
  return undefined
}

/** A ship that leaves on one of 36 bearings; undefined while somebody is in front of the harbour. */
function depart(world, roll) {
  const to = 10 * whole(roll, [0, 35])
  return isClear(STATION, world.ships, TRAFFIC.roomAtStation) ? join(world, roll, STATION, to, to) : undefined
}

/** The sweep in which the next one comes. */
const nextShip = (roll, now) => now + whole(roll, TRAFFIC.gaps[now < HOUR ? 0 : 1])

/** The ships that are there when the watch begins. */
export function firstShips(world) {
  const roll = dice(world.seed, 'traffic', 0)
  const next = nextShip(roll, 0)
  return TRAFFIC.start.reduce((before, miles) => arrive(before, roll, miles) ?? before, { ...world, next })
}

/** One more ship, if it is time for one and there is room. */
export function bringTraffic(world) {
  const nobody = { world, events: [] }
  if (world.sweep < world.next || world.sweep > WATCH - LAST_CALL || world.ships.length >= TRAFFIC.most) return nobody
  const roll = dice(world.seed, 'traffic', world.sweep)
  const joined = roll() < TRAFFIC.leaving ? depart(world, roll) : arrive(world, roll, RIM)
  if (joined === undefined) return nobody
  const ship = joined.ships.at(-1)
  return { world: { ...joined, next: nextShip(roll, world.sweep) }, events: [{ type: ship.to === null ? 'contact' : 'leaving', ship }] }
}
