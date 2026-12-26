// Where things are and how close they come. The station is at 0, 0; x grows to the east, y to the north.
// A way is what a ship sails in one sweep: from x, y by dx, dy, in a straight line.
import { MILES, PILOTS } from './rules.mjs'

const RADIANS = Math.PI / 180

/** A course as sailors write it: 7 is 007. */
export const threeDigits = (course) => String(Math.round(course) % 360).padStart(3, '0')
/** Miles, rounded down, so that no distance reads as one that would be safe. */
export const tenths = (miles) => (Math.floor(miles * 10) / 10).toFixed(1)
/** 0..360, from north by the east. */
export const bearing = (x, y) => (Math.atan2(x, y) / RADIANS + 360) % 360
/** Degrees from one course to another the shorter way, to starboard above zero. */
export const turn = (from, to) => 180 - ((((from - to + 180) % 360) + 360) % 360)
/** What lies so many miles away on this bearing. */
export const at = (degrees, miles) => ({ x: Math.sin(degrees * RADIANS) * miles, y: Math.cos(degrees * RADIANS) * miles })
export const range = ({ x, y }) => Math.hypot(x, y)
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
/** Whether all the others are at least so far away. */
export const isClear = (place, others, miles) => others.every((other) => distance(place, other) >= miles)

export function wayOf({ x, y, course, speed }) {
  const { x: dx, y: dy } = at(course, MILES[speed])
  return { x, y, dx, dy }
}

/** Where on its way a ship is at a time 0..1 of the sweep. */
export const along = ({ x, y, dx, dy }, time) => ({ x: x + dx * time, y: y + dy * time })

/** The times 0..1 at which a way crosses the circle of this radius around the station. */
function crossings({ x, y, dx, dy }, radius) {
  const a = dx * dx + dy * dy
  const b = x * dx + y * dy
  const root = Math.sqrt(b * b - a * (x * x + y * y - radius * radius))
  // Without a crossing, or without a way, these are no numbers and fall out.
  return [(-b - root) / a, (-b + root) / a].filter((time) => time >= 0 && time <= 1)
}

/** The last time at which it does, if it does. */
export const crossing = (way, radius) => crossings(way, radius).at(-1)

/** How close two ways come to each other, not counting the time in which one of the two is with the pilots. */
export function approach(one, other) {
  const [x, y, dx, dy] = [one.x - other.x, one.y - other.y, one.dx - other.dx, one.dy - other.dy]
  const closest = Math.min(1, Math.max(0, -(x * dx + y * dy) / (dx * dx + dy * dy))) || 0
  const isAtSea = (way, time) => range(along(way, time)) >= PILOTS - 1e-9
  const times = [0, 1, closest, ...crossings(one, PILOTS), ...crossings(other, PILOTS)]
  return Math.min(...times.filter((time) => isAtSea(one, time) && isAtSea(other, time)).map((time) => Math.hypot(x + dx * time, y + dy * time)))
}
