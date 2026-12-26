// Plays many watches with one of the operators and counts how they went. As a program it prints the numbers of SW-11:
//
//   node sdk/examples/slack-water/testing/fairness.mjs [watches [operator [first seed]]]
import { createWatch, sweep } from '../harbour/world.mjs'
import { blindToShips, careful, readWorld, straightHome } from './operators.mjs'

/** Plays so many seeds, one after the other from `first`. */
export function playWatches(operator, watches, first = 1) {
  const sum = { withIncident: 0, incidents: 0, aground: 0, near: 0, ships: 0, handled: 0, strayed: 0, handedOver: 0, orders: 0, firstHandled: 0 }
  for (let seed = first; seed < first + watches; seed += 1) {
    const decide = operator()
    let world = createWatch(seed)
    let firstHandled = 0
    while (!world.over) {
      const orders = decide(readWorld(world))
      sum.orders += Object.keys(orders).length
      world = sweep(world, orders).world
      if (firstHandled === 0 && world.tally.handled > 0) firstHandled = world.sweep
    }
    const { incidents, near, names, handled, strayed } = world.tally
    if (incidents.length > 0) sum.withIncident += 1
    sum.incidents += incidents.length
    sum.aground += incidents.filter(({ aground }) => aground).length
    sum.near += near
    sum.ships += names.length
    sum.handled += handled
    sum.strayed += strayed.length
    sum.handedOver += world.ships.length
    sum.firstHandled += firstHandled
  }
  return sum
}

export const OPERATORS = { careful, straightHome, blindToShips }

if (process.argv[1] === import.meta.filename) {
  const [watches, only, first] = [Number(process.argv[2] ?? 200), process.argv[3], Number(process.argv[4] ?? 1)]
  for (const [name, operator] of Object.entries(OPERATORS)) {
    if (only !== undefined && only !== name) continue
    const { withIncident, ...sum } = playWatches(operator, watches, first)
    const each = Object.entries(sum).map(([what, count]) => `${what} ${(count / watches).toFixed(1)}`)
    console.log(`${name}: ${withIncident} of ${watches} watches with an incident (${((100 * withIncident) / watches).toFixed(1)} %). A watch: ${each.join(', ')}`)
  }
}
