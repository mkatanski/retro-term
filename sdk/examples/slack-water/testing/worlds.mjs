// Worlds for the tests: a watch without traffic, with exactly the ships that a test needs.
import { createWatch, sweep } from '../harbour/world.mjs'

/** A ship as a test wants it: on its course already, there for long, on its way to the mouth. */
export const ship = (letter, given = {}) => {
  const { course = 0, speed = 2 } = given
  return { letter, name: `${letter}-SHIP`, number: letter.charCodeAt(0), to: null, x: 0, y: 8, course, speed, wanted: { course, speed }, since: -99, ...given }
}

/** A watch with these ships only, no shoals, no echo and no traffic, unless `given` says so. */
export const quiet = (ships, given = {}) => ({ ...createWatch(1), ships, shoals: [], echo: null, next: Infinity, near: {}, warnings: [], ...given })

/** Lets sweeps pass; `orders` belong to the first one. */
export function pass(world, sweeps, orders = {}) {
  const events = []
  for (let index = 0; index < sweeps; index += 1) {
    const next = sweep(world, index === 0 ? orders : {})
    world = next.world
    events.push(...next.events)
  }
  return { world, events }
}

export const named = (events, type) => events.filter((event) => event.type === type)

/** What `game.view()` would give of such a world in the middle of a watch. */
export const viewOf = (world, given = {}) => (
  { world, radio: { lines: [], said: [], last: 0 }, pending: {}, selected: null, typed: '', note: null, calm: false, cover: null, columns: 80, rows: 24, ...given })
