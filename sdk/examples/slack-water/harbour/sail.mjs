// One sweep of the ships that are on the radar, and what comes of it: orders, incidents, near misses, arrivals.
// The warnings use it, too, a few sweeps ahead. So a warning is always right.
import { hasEcho } from './echo.mjs'
import { coolDown, hornReady } from './generator.mjs'
import { APART, COLLISION, EXIT, HORN, NEAR, PILOTS, RIM } from './rules.mjs'
import { isTaken, steer } from './ships.mjs'
import { count } from './tally.mjs'
import { along, approach, bearing, crossing, distance, range, turn, wayOf } from './ways.mjs'

const lettersOf = (ships) => ships.map(({ letter }) => letter)
const namesOf = (ships) => ships.map(({ name }) => name)
const incident = (ships, aground) => ({ type: 'incident', ships: lettersOf(ships), names: namesOf(ships), aground })

/** What the ships are told: the orders, and the horn, which is stronger than any of them. */
function command(world, orders) {
  const events = []
  const isHeard = Boolean(orders.horn) && hornReady(world)
  let stopped = 0
  const ships = world.ships.map((ship) => {
    const order = orders[ship.letter]
    const isStopped = isHeard && range(ship) <= HORN
    const horn = isStopped ? { speed: 0 } : {}
    if (isStopped) stopped += 1
    if (order) events.push({ type: 'order', ship, ...order, ...horn })
    return { ...ship, ...horn, wanted: { ...ship.wanted, ...order, ...horn } }
  })
  if (orders['*'] && hasEcho(world)) events.push({ type: 'silence' })
  if (isHeard) events.push({ type: 'horn', stopped })
  return { ships, events, heat: coolDown(world.heat, isHeard) }
}

/** Whoever comes too close to a shoal is lost. */
function runAground(sailing, shoals) {
  const lost = sailing.filter(({ way }) => shoals.some((shoal) => approach(way, { ...shoal, dx: 0, dy: 0 }) < shoal.radius))
  return { sailing: sailing.filter((one) => !lost.includes(one)), events: lost.map(({ ship }) => incident([ship], true)) }
}

/** What comes of two ships that are close, pair by pair. `before` has the near misses that are not over yet. */
function meet(sailing, before) {
  const events = []
  const near = {}
  const lost = new Set()
  let closest = null
  const pairs = sailing.flatMap((one, index) => sailing.slice(index + 1).map((other) => [one, other]))
  for (const [one, other] of pairs) {
    // One of them may have been lost in this very sweep.
    if (lost.has(one) || lost.has(other)) continue
    const miles = approach(one.way, other.way)
    const ships = [one.ship, other.ship]
    if (miles < (closest?.miles ?? Infinity)) closest = { miles, names: namesOf(ships) }
    if (miles < COLLISION) {
      events.push(incident(ships, false))
      lost.add(one).add(other)
      continue
    }
    const pair = lettersOf(ships).join(' ')
    const isNew = before[pair] === undefined
    if (isNew && miles < NEAR) events.push({ type: 'near', ships: lettersOf(ships), miles })
    const isStill = !isNew && distance(along(one.way, 1), along(other.way, 1)) < APART
    if (miles < NEAR || isStill) near[pair] = Math.min(miles, before[pair] ?? Infinity)
  }
  return { sailing: sailing.filter((one) => !lost.has(one)), events, near, closest }
}

/** How it ends for a ship on this way: 'handled', 'strayed', or null if it is still on the radar. */
function endOf(ship, way) {
  const end = along(way, 1)
  if (isTaken(ship, crossing(way, PILOTS) === undefined ? range(end) : PILOTS)) return 'handled'
  if (range(end) <= RIM) return null
  const exit = along(way, crossing(way, RIM) ?? 1)
  return ship.to !== null && Math.abs(turn(bearing(exit.x, exit.y), ship.to)) <= EXIT ? 'handled' : 'strayed'
}

/** One sweep. Gives the world after it, what has happened, and all who were near each other, also those who are gone. */
export function sail(world, orders = {}) {
  const told = command(world, orders)
  const steered = told.ships.map(steer).map((ship) => ({ ship, way: wayOf(ship) }))
  const afloat = runAground(steered, world.shoals)
  const met = meet(afloat.sailing, world.near)
  const ended = met.sailing.map(({ ship, way }) => ({ type: endOf(ship, way), ship: { ...ship, ...along(way, 1) } }))

  const ships = ended.filter(({ type }) => type === null).map(({ ship }) => ship)
  const events = [...told.events, ...afloat.events, ...met.events, ...ended.filter(({ type }) => type !== null)]
  const isThere = (letter) => lettersOf(ships).includes(letter)
  const near = Object.fromEntries(Object.entries(met.near).filter(([pair]) => pair.split(' ').every(isThere)))
  const sweep = world.sweep + 1
  const tally = count(world.tally, events, met.closest, sweep)
  return { world: { ...world, sweep, ships, near, heat: told.heat, tally }, events, near: met.near }
}
