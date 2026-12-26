// A typed line becomes an order, or an answer that says what is wrong with it. It changes nothing.
import { hasEcho } from '../harbour/echo.mjs'
import { hornReady } from '../harbour/generator.mjs'
import { SPEEDS } from '../harbour/rules.mjs'

const COMMANDS = ['HORN', 'PAUSE', 'HELP', 'QUIT']
const SPEED = SPEEDS.join('|')
/** Ship, course or turn, speed, once the spaces are gone. Everything may be missing: then we know what to ask for. */
const ORDER = new RegExp(`^([A-Z*])?(?:([+-]?)(\\d+))?(${SPEED})?$`)
const SPEED_FIRST = new RegExp(`^([A-Z*]?)(${SPEED})([+-]?\\d+)$`)

/**
 * `{ ship, course, speed }` with what the line has of them, `{ command }`, or `{ problem }`.
 * `pending` are the orders of this sweep so far: a turn counts from them, so several turns add up.
 * A line that names no ship is for the `selected` one.
 */
export function readOrder(line, world, pending, selected = null) {
  const text = line.toUpperCase().replaceAll(/\s/g, '')
  if (text === 'HORN' && !hornReady(world)) return { problem: 'THE HORN IS NOT READY' }
  if (COMMANDS.includes(text)) return { command: text.toLowerCase() }

  const found = ORDER.exec(text.replace(SPEED_FIRST, '$1$3$2'))
  if (found === null) return { problem: 'SAY AGAIN? TRY K 270 SLOW' }
  const [, letter = selected, sign, number, speed] = found
  if (letter === null) return { problem: `WHICH SHIP? TRY K ${text}` }
  const ship = letter === '*' && hasEcho(world) ? { wanted: { course: 0 } } : world.ships.find((one) => one.letter === letter)
  if (ship === undefined) return { problem: `NO SHIP ${letter}` }
  if (number === undefined && speed === undefined) return { problem: `WHAT SHALL ${letter} DO? TRY ${letter} 270` }

  const order = { ship: letter }
  if (number !== undefined) {
    const value = Number(number)
    if (sign === '' && value > 359) return { problem: 'COURSE IS 000 TO 359' }
    if (sign !== '' && value > 179) return { problem: 'A TURN IS 0 TO 179 DEGREES' }
    const from = pending[letter]?.course ?? ship.wanted.course
    order.course = sign === '' ? value : (from + (sign === '+' ? value : -value) + 360) % 360
  }
  if (speed !== undefined) order.speed = SPEEDS.indexOf(speed)
  return order
}

/** An arrow is short for a line that could have been typed. `ship` is the selected one, as it will be told. */
export function lineFor(arrow, { letter, wanted }) {
  if (arrow === 'left') return `${letter} -10`
  if (arrow === 'right') return `${letter} +10`
  const speed = wanted.speed + (arrow === 'up' ? 1 : -1)
  return `${letter} ${SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, speed))]}`
}
