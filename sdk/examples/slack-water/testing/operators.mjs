// Hands that play the game, to measure whether a watch is fair. They get only what a player can read on the screen:
// `{ ships: [{ letter, x, y, course, speed, to }], shoals: [{ x, y, radius }] }`, places rounded as in the table.
// What they told each ship they have to remember themselves.
import { MILES, RIM, SPEEDS, TURN } from '../harbour/rules.mjs'
import { at, bearing, range, turn } from '../harbour/ways.mjs'

const [STOP, SLOW, HALF, FULL] = [0, 1, 2, 3]
/** Sweeps that the careful operator looks ahead, and the miles that make it uneasy. */
const FAR = 14
const [WIDE_OF_SHIPS, WIDE_OF_SHOALS] = [1.15, 0.35]
/** From here on a ship on its way to the mouth has to slow down. */
const ARRIVING = 1.3
/** A little less than the pilots take, since places are read from a table that rounds. */
const HANDED_OVER = 0.45

/** What the table of the game shows of this world. */
export const readWorld = ({ ships, shoals }) => ({
  shoals,
  ships: ships.map(({ letter, to, course, speed, x, y }) => ({ letter, to, course, speed, ...at(Math.round(bearing(x, y)), Math.round(range({ x, y }) * 10) / 10) })),
})

/** The course that leads straight to where a ship wants to go. */
function straight({ x, y, to }) {
  const goal = to === null ? { x: 0, y: 0 } : at(to, RIM)
  return Math.round(bearing(goal.x - x, goal.y - y)) % 360
}

/** Where a ship will be after each sweep if it is told this now. It ends where the ship leaves the radar. */
function track(ship, wanted) {
  let { x, y, course, speed } = ship
  const places = [{ x, y }]
  for (let sweeps = 0; sweeps < FAR; sweeps += 1) {
    course += Math.max(-TURN, Math.min(TURN, turn(course, wanted.course)))
    speed += Math.sign(wanted.speed - speed)
    const step = at(course, MILES[speed])
    x += step.x
    y += step.y
    places.push({ x, y })
    if (range({ x, y }) > RIM || (ship.to === null && range({ x, y }) < HANDED_OVER)) break
  }
  return places
}

/** How close two get between two sweeps, both on a straight way. */
function closest(a, b, c, d) {
  const [x, y] = [a.x - c.x, a.y - c.y]
  const [dx, dy] = [b.x - a.x - d.x + c.x, b.y - a.y - d.y + c.y]
  const time = Math.min(1, Math.max(0, -(x * dx + y * dy) / (dx * dx + dy * dy))) || 0
  return Math.hypot(x + dx * time, y + dy * time)
}

/** After how many sweeps this way gets into trouble; Infinity if it does not. */
function trouble(ship, places, others, shoals) {
  for (let index = 1; index < places.length; index += 1) {
    const [from, to] = [places[index - 1], places[index]]
    if (ship.to === null && range(to) > RIM && range(from) <= RIM) return index
    if (shoals.some((shoal) => closest(from, to, shoal, shoal) < shoal.radius + WIDE_OF_SHOALS)) return index
    const isWithPilots = (a, b) => range(a) < HANDED_OVER && range(b) < HANDED_OVER
    if (isWithPilots(from, to)) continue
    for (const other of others) {
      if (index >= other.length || isWithPilots(other[index - 1], other[index])) continue
      if (closest(from, to, other[index - 1], other[index]) < WIDE_OF_SHIPS) return index
    }
  }
  return Infinity
}

/** Every order that might help, the ones closest to the straight course at HALF first. */
const CHOICES = [HALF, FULL, SLOW, STOP].flatMap((speed, dislike) =>
  Array.from({ length: 25 }, (_, index) => ({ aside: (index % 2 ? 15 : -15) * Math.ceil(index / 2), speed, cost: Math.ceil(index / 2) + dislike * 2.5 })))
  .sort((a, b) => a.cost - b.cost)

/** Looks ahead, and gives one order a sweep at most: nobody types more in four seconds. */
export function careful() {
  const told = {}
  return ({ ships, shoals }) => {
    const wantedOf = (ship) => told[ship.letter] ?? { course: ship.course, speed: ship.speed }
    const tracks = new Map(ships.map((ship) => [ship.letter, track(ship, wantedOf(ship))]))
    const othersOf = (ship) => [...tracks].filter(([letter]) => letter !== ship.letter).map(([, places]) => places)
    const dangers = ships.map((ship) => ({ ship, when: trouble(ship, tracks.get(ship.letter), othersOf(ship), shoals) })).sort((a, b) => a.when - b.when)

    const tell = (ship, order) => {
      told[ship.letter] = order
      return { [ship.letter]: order }
    }
    const choose = (ship) => {
      const most = ship.to === null && range(ship) < 3 ? HALF : FULL
      let best
      for (const { aside, speed } of CHOICES) {
        if (speed > most) continue
        const order = { course: (straight(ship) + aside + 360) % 360, speed: ship.to === null && range(ship) < ARRIVING ? Math.min(speed, SLOW) : speed }
        const when = trouble(ship, track(ship, order), othersOf(ship), shoals)
        if (when === Infinity) return { order, when }
        if (when > (best?.when ?? 0)) best = { order, when }
      }
      return best
    }

    for (const { ship, when } of dangers) {
      if (when === Infinity) break
      const better = choose(ship)
      if (better && better.when > when) return tell(ship, better.order)
    }
    // Nobody is in trouble that can be helped: bring somebody closer to the way it wants to go. Who arrives comes first.
    for (const ship of [...ships].sort((a, b) => range(a) - range(b))) {
      const wanted = wantedOf(ship)
      const better = choose(ship)
      if (better?.when !== Infinity) continue
      const off = ({ course, speed }) => Math.abs(turn(course, straight(ship))) + 10 * Math.abs(speed - (ship.to === null && range(ship) < ARRIVING ? SLOW : HALF))
      if (off(wanted) > off(better.order) + 4) return tell(ship, better.order)
    }
    return {}
  }
}

/** Sends every ship straight to where it wants to go, all of them at once, and looks at nothing else. */
export const straightHome = () => ({ ships }) =>
  Object.fromEntries(ships.map((ship) => [ship.letter, { course: straight(ship), speed: ship.to === null && range(ship) < ARRIVING ? SLOW : HALF }]))

/** Steers clear of the shoals, but never looks at the other ships. */
export const blindToShips = () => ({ ships, shoals }) =>
  Object.fromEntries(ships.map((ship) => {
    const speed = ship.to === null && range(ship) < ARRIVING ? SLOW : HALF
    const asides = CHOICES.filter((one) => one.speed === HALF).map(({ aside }) => (straight(ship) + aside + 360) % 360)
    return [ship.letter, { course: asides.find((course) => trouble({ ...ship, to: 0 }, track(ship, { course, speed }), [], shoals) === Infinity) ?? straight(ship), speed }]
  }))

/** The line that a player would type for this order. */
export const lineOf = ([letter, { course, speed }]) => `${letter} ${String(course).padStart(3, '0')} ${SPEEDS[speed]}`
