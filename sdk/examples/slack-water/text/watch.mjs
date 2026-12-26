// The page of a watch: the radar on the left, table and station on the right, the warning and the order below them.
import { SPEEDS } from '../harbour/rules.mjs'
import { tenths, threeDigits } from '../harbour/ways.mjs'
import { drawRadar, halfWidth, radiusFor } from './radar.mjs'
import { drawStation, MACHINES } from './station.mjs'
import { drawTable } from './table.mjs'

/** The width of the column beside the radar, and the row in which the radio begins, below the table. */
const SIDE = 36
const RADIO = 12
/** Rows that the radar leaves free: the state of the watch above it, the warning and the order below, and a blank one. */
const FREE = 4

function dangerOf({ kind, miles, aground }) {
  if (aground) return 'RUNS AGROUND'
  return kind === 'near' ? `PASS AT ${tenths(miles)} MILES` : 'COLLIDE'
}

/** The most urgent warning, in words, and who else is in danger. */
function warningOf(warnings) {
  if (warnings.length === 0) return ''
  const [worst] = warnings
  // Two ships may have two warnings, one for their near miss and one for their collision.
  const [first, ...others] = new Set(warnings.map(({ ships }) => ships.join(' AND ')))
  const also = others.length > 0 ? `   ALSO ${others.join(', ')}` : ''
  return `! ${first} ${dangerOf(worst)} IN ${worst.in} SWEEP${worst.in > 1 ? 'S' : ''}${also}`
}

/** What will be sent at the end of the sweep, the latest first. */
function sentOf(pending) {
  const orders = Object.entries(pending).filter(([letter]) => letter !== 'horn').reverse()
  const words = orders.map(([letter, { course, speed }]) => [letter, course !== undefined && threeDigits(course), SPEEDS[speed]].filter(Boolean).join(' '))
  return words.length > 0 ? `SENT ${words.join(', ')}` : ''
}

/** Where the radar stands, and the generator with a free row above and below it. */
export function placesOfWatch({ columns, rows }) {
  const radius = radiusFor(rows - FREE, columns - SIDE - 2)
  const radar = { col: 0, row: 1 + Math.floor((rows - FREE - 2 * radius) / 2), cols: 2 * halfWidth(radius) + 1, rows: 2 * radius + 1 }
  return { radar, generator: { col: radar.cols + 1, row: rows - 2 - MACHINES, cols: SIDE, rows: 4 } }
}

/** Draws everything but the first and the last line. Gives what belongs beside the order that is typed, and where that is. */
export function drawWatch(page, view) {
  const { world, pending, selected, rows } = view
  const { radar, generator } = placesOfWatch(view)
  const left = generator.col
  drawRadar(page, view, radar.row, (radar.rows - 1) / 2)
  drawTable(page, view, 1, left)
  drawStation(page, view, { top: RADIO, bottom: rows - 2, left, width: SIDE })
  page.put(rows - 2, 0, warningOf(world.warnings), 'b')
  const hint = selected ? `ARROWS STEER ${selected}. OR TYPE 270 SLOW` : ''
  return { left, beside: sentOf(pending) || hint }
}
