// The radar in letters. North is up, and the station `+` is in the middle.
import { hasEcho } from '../harbour/echo.mjs'
import { EXIT, RIM, TRACK } from '../harbour/rules.mjs'
import { goalOf, shipAsTold, wayAhead } from '../harbour/ships.mjs'
import { at, distance } from '../harbour/ways.mjs'
import { goalLetter, lookOf } from './page.mjs'

/** By how much a letter is higher than wide. */
const WIDER = 2.1

/** Columns from the station to the rim. Rounded down, or the column beside the radar would lose a letter in some windows. */
export const halfWidth = (radius) => Math.floor(radius * WIDER)

/** The largest radius that fits into so many rows and columns. */
export const radiusFor = (rows, columns) => Math.min(Math.floor(rows / 2), Math.floor(columns / 2 / WIDER))

/** `radius` is in rows, `top` is the first of them. What is drawn later hides what was there before: ships hide everything. */
export function drawRadar(page, view, top, radius) {
  const { world, selected, pending } = view
  const wide = halfWidth(radius)
  const row = ({ y }) => top + radius - Math.round((y / RIM) * radius)
  const column = ({ x }) => wide + Math.round((x / RIM) * wide)
  const mark = (place, letter) => page.put(row(place), column(place), letter)

  for (const miles of [RIM / 2, RIM]) for (let angle = 0; angle < 360; angle += 0.5) mark(at(angle, miles), '.')
  drawGoals(page, view, row, column)

  const ship = shipAsTold(world, selected, pending)
  if (ship) for (const place of wayAhead(ship, TRACK)) mark(place, ':')

  drawShoals(page, world.shoals, { top, radius, wide })
  mark({ x: 0, y: 0 }, '+')
  if (hasEcho(world)) mark(world.echo, '*')
  drawShips(page, view, row, column)
}

/** Where the ships want to go, in small letters. The goal of the selected one is as wide as it may miss it. */
function drawGoals(page, { world, selected }, row, column) {
  const station = { x: 0, y: 0 }
  page.put(row(station) + 1, column(station) - 2, 'mouth')

  const leaving = world.ships.filter(({ to }) => to !== null)
  for (const ship of leaving.filter(({ letter }) => letter === selected)) {
    for (let aside = -EXIT; aside <= EXIT; aside += 1) {
      const place = goalOf({ to: ship.to + aside })
      page.put(row(place), column(place), goalLetter(ship))
    }
  }
  // Ships with the same goal have their letters one behind the other, the later ones further in.
  const taken = new Set()
  for (const ship of leaving) {
    const cellAt = (miles) => [row(at(ship.to, miles)), column(at(ship.to, miles))]
    let miles = RIM
    while (taken.has(cellAt(miles).join())) miles -= 0.5
    taken.add(cellAt(miles).join())
    page.put(...cellAt(miles), goalLetter(ship))
  }
}

function drawShoals(page, shoals, { top, radius, wide }) {
  for (let line = 0; line <= 2 * radius; line += 1) {
    for (let index = 0; index <= 2 * wide; index += 1) {
      const place = { x: ((index - wide) / wide) * RIM, y: ((radius - line) / radius) * RIM }
      // A quarter of a line more, or a shoal between two lines would look smaller than it is.
      if (shoals.some((shoal) => distance(place, shoal) < shoal.radius + RIM / radius / 4)) page.put(top + line, index, '#')
    }
  }
}

/** Ships that are in the same place stand side by side. */
function drawShips(page, view, row, column) {
  const taken = new Set()
  for (const ship of view.world.ships) {
    let place = column(ship)
    while (taken.has(`${row(ship)} ${place}`)) place += 1
    taken.add(`${row(ship)} ${place}`)
    page.put(row(ship), place, ship.letter, lookOf(view, ship.letter))
  }
}
