// Reads the game from the screen alone, as a player does: the table, and the shoals that the radar draws.
import { RIM, SPEEDS } from '../harbour/rules.mjs'
import { at } from '../harbour/ways.mjs'

const ROW = /^([A-Z]) .{9} (\d{3}) +([\d.]+) {2}(\d{3}) (STOP|SLOW|HALF|FULL) (MOUTH|\d{3})/

/** What an operator needs, from the 24 rows of an 80 by 24 screen; null while the radar is not to be seen. */
export function readScreen(rows) {
  if (!rows[1]?.includes('SHIP        BRG')) return null
  const ships = rows.map((row) => ROW.exec(row.slice(44))).filter((found) => found !== null)
    .map(([, letter, bearing, range, course, speed, to]) => (
      { letter, ...at(Number(bearing), Number(range)), course: Number(course), speed: SPEEDS.indexOf(speed), to: to === 'MOUTH' ? null : Number(to) }))
  return { ships, shoals: readShoals(rows) }
}

/** Neighbouring `#` are one shoal; a circle around the middle of them is good enough to steer clear. */
function readShoals(rows) {
  const marks = rows.slice(1, 22).flatMap((row, line) => [...row.slice(0, 43)].flatMap((letter, column) => (letter === '#' ? [{ x: ((column - 21) / 21) * RIM, y: ((10 - line) / 10) * RIM }] : [])))
  const groups = []
  for (const mark of marks) {
    const group = groups.find((others) => others.some((other) => Math.hypot(other.x - mark.x, other.y - mark.y) < 1.5))
    if (group) group.push(mark)
    else groups.push([mark])
  }
  const middle = (group, axis) => group.reduce((sum, mark) => sum + mark[axis], 0) / group.length
  return groups.map((group) => ({ x: middle(group, 'x'), y: middle(group, 'y'), radius: 1.2 }))
}
