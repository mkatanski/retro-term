// How do I draw something that moves?
//
// Say where everything is now, and give it an `id`. What has the same one as before is the same thing in another place. The
// sonar does the rest by itself: its beam turns, and each echo moves when the beam strikes it.
import { hasEcho } from '../harbour/echo.mjs'
import { CALM, EXIT, PILOTS, RIM, SWEEP_MS, TRACK } from '../harbour/rules.mjs'
import { shipAsTold, wayAhead } from '../harbour/ships.mjs'
import { at, bearing, range } from '../harbour/ways.mjs'

/** The scene has units of its own, 100 by 100, so it grows with the window. */
const [SIZE, RADIUS] = [100, 43]
const CENTER = [SIZE / 2, SIZE / 2]
const units = (miles) => (miles / RIM) * RADIUS
/** North is up, but the monitor counts from the upper left corner. */
const position = ({ x, y }) => [CENTER[0] + units(x), CENTER[1] - units(y)]

/** From the middle to the letters around the rim, which are higher than wide. So is the area: above and below there is more room. */
const OUTSIDE = { x: 47.5, y: 51 }
/** Degrees to either side that mark the goal of a ship that is not selected. */
const NOTCH = 1.5

const echoOf = (id, label, place, look) => (
  { id, label, bearing: bearing(place.x, place.y), distance: Math.min(1, range(place) / RIM), ...look })

function sonar({ world, calm }) {
  const echoes = world.ships.map((ship) => echoOf(ship.name, ship.letter, ship, { size: 0.5, light: 0.7 }))
  // Dimmer than any ship. Nobody says why.
  if (hasEcho(world)) echoes.push(echoOf('*', '*', world.echo, { size: 0.3, light: 0.2 }))
  return { type: 'sonar', id: 'sonar', center: CENTER, radius: RADIUS, sweep: (SWEEP_MS / 1000) * (calm ? CALM : 1), rings: [{ at: 0.5 }], echoes }
}

/** The corners of a shoal, in parts of its radius: uneven like rock, but nowhere closer than the rules have it. */
const CORNERS = [1.1, 1.25, 1.1, 1.15, 1.1, 1.25, 1.2, 1.1, 1.1, 1.2, 1.1, 1.15]

function shoal({ x, y, radius }, index) {
  const points = CORNERS.map((part, corner) => {
    const reach = at((corner * 360) / CORNERS.length, radius * part)
    return position({ x: x + reach.x, y: y + reach.y })
  })
  return { type: 'polygon', id: `shoal ${index}`, points, fill: 0.25, light: 0.6 }
}

/** The harbour, and a letter on the rim for each ship that leaves. The selected one shows how far it may miss its place. */
function goals({ world, selected }) {
  const leaving = world.ships.filter(({ to }) => to !== null)
  return [
    { type: 'circle', id: 'harbour', center: CENTER, radius: units(PILOTS) },
    { type: 'text', id: 'mouth', at: position({ x: 0, y: -1.2 }), text: 'mouth', align: 'center' },
    ...leaving.flatMap(({ letter, name, to }) => {
      const aside = letter === selected ? EXIT : NOTCH
      const { x, y } = at(to, 1)
      // Ships with the same goal would write over each other, so each writes all of them.
      const letters = leaving.filter((other) => other.to === to).map((other) => other.letter.toLowerCase()).join('')
      return [
        { type: 'arc', id: `exit ${name}`, center: CENTER, radius: RADIUS, from: to - aside, to: to + aside, width: 4, light: 1.2 },
        { type: 'text', id: `goal ${name}`, at: [CENTER[0] + OUTSIDE.x * x, CENTER[1] - OUTSIDE.y * y], text: letters, align: 'center' },
      ]
    }),
  ]
}

/** Where the selected ship will be, also with the orders that are not sent yet. */
function way({ world, selected, pending }) {
  const ship = shipAsTold(world, selected, pending)
  const places = ship ? [ship, ...wayAhead(ship, TRACK)] : []
  return places.length > 1 ? [{ type: 'line', id: 'way', points: places.map(position) }] : []
}

/** What the text shows inverse is in a ring here. */
function dangers({ warnings, ships }) {
  const inDanger = ships.filter(({ letter }) => warnings.some((warning) => warning.ships.includes(letter)))
  return inDanger.map((ship) => ({ type: 'circle', id: `danger ${ship.name}`, center: position(ship), radius: 4, blink: 1, light: 1.5 }))
}

/** All that the radar of letters shows, over the place where it stands. */
export const radarScene = (view, area) => (
  { area, view: [SIZE, SIZE], opaque: true, elements: [...view.world.shoals.map(shoal), sonar(view), ...goals(view), ...way(view), ...dangers(view.world)] })
