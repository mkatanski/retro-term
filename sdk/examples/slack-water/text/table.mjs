// The table of the ships, and below it what the selected one is doing and what it needs.
import { hasEcho } from '../harbour/echo.mjs'
import { ARRIVING, SPEEDS } from '../harbour/rules.mjs'
import { courseToGoal, shipAsTold } from '../harbour/ships.mjs'
import { bearing, range, threeDigits } from '../harbour/ways.mjs'
import { goalLetter, lookOf } from './page.mjs'

const HEAD = 'SHIP        BRG  RNG  CRS SPD  TO'
/** Rows from the head to the line below the table: there is room for eight ships and the echo. */
const BELOW = 10

const place = (thing) => `${threeDigits(bearing(thing.x, thing.y))} ${range(thing).toFixed(1).padStart(4)}`

function rowOf(ship) {
  const { letter, name, course, speed, to } = ship
  const goal = to === null ? 'MOUTH' : `${threeDigits(to)} ${goalLetter(ship)}`
  return `${letter} ${name.padEnd(9)} ${place(ship)}  ${threeDigits(course)} ${SPEEDS[speed]} ${goal}`
}

/** The way to its goal: a course, and close to the station also the speed that the pilots ask for. */
function needOf(ship) {
  const course = threeDigits(courseToGoal(ship))
  if (ship.to !== null) return `EXIT ${goalLetter(ship)} IS ON ${course}`
  return range(ship) > ARRIVING ? `MOUTH IS ON ${course}` : `MOUTH: ${course} SLOW`
}

export function drawTable(page, view, top, left) {
  const { world, selected, pending } = view
  page.put(top, left, HEAD)
  world.ships.forEach((ship, index) => {
    if (ship.letter === selected) page.put(top + 1 + index, left - 1, '>', 'b')
    page.put(top + 1 + index, left, rowOf(ship), lookOf(view, ship.letter))
  })
  if (hasEcho(world)) page.put(top + 1 + world.ships.length, left, `* -------   ${place(world.echo)}  --- ---- -----`)

  const ship = shipAsTold(world, selected, pending)
  const doing = ship && `${ship.letter} STEERS ${threeDigits(ship.wanted.course)} ${SPEEDS[ship.wanted.speed]}, ${needOf(ship)}`
  page.put(top + BELOW, left, doing ?? 'TAB OR A LETTER SELECTS A SHIP')
}
