// How a ship sails: what it was told becomes its course and its speed, one step in each sweep.
import { PILOTS, RIM, SLOW, TURN } from './rules.mjs'
import { along, at, bearing, range, turn, wayOf } from './ways.mjs'

/** One step of the helm and one of the engine. */
export function steer(ship) {
  const { course, speed, wanted } = ship
  const helm = Math.max(-TURN, Math.min(TURN, turn(course, wanted.course)))
  return { ...ship, course: (course + helm + 360) % 360, speed: speed + Math.sign(wanted.speed - speed) }
}

/** The ship at the end of a sweep in which it keeps its course. */
export const move = (ship) => ({ ...ship, ...along(wayOf(ship), 1) })

/** The ship a sweep later, if nothing happens to it. */
export const onward = (ship) => move(steer(ship))

/** Whether the pilots take a ship that comes so close to the station. */
export const isTaken = ({ to, speed }, miles) => to === null && speed <= SLOW && miles <= PILOTS

/** The ship with this letter as it will be told when the sweep ends; undefined if there is none. */
export function shipAsTold({ ships }, letter, orders) {
  const ship = ships.find((one) => one.letter === letter)
  return ship && { ...ship, wanted: { ...ship.wanted, ...orders[letter] } }
}

/** Where it will be after each of the next sweeps, until the pilots take it or it has left the radar. */
export function wayAhead(ship, sweeps) {
  const places = []
  let ahead = onward(ship)
  while (places.length < sweeps && range(ahead) <= RIM && !isTaken(ahead, range(ahead))) {
    places.push(ahead)
    ahead = onward(ahead)
  }
  return places
}

/** Where it wants to go: to the station, or to its place on the rim. */
export const goalOf = ({ to }) => (to === null ? { x: 0, y: 0 } : at(to, RIM))

/** The course that leads straight there. */
export function courseToGoal(ship) {
  const goal = goalOf(ship)
  return bearing(goal.x - ship.x, goal.y - ship.y)
}
