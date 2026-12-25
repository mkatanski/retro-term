import type { Pen, StrokeList } from '../gpu/pictures'
import { RING_CPU, ringDistance } from './echo-place'
import type { Scope } from './scope'

const TURN = 2 * Math.PI
const DEGREE = Math.PI / 180

/** How far a straight piece may leave its circle, CSS px. */
const FLATNESS = 0.3
const RIM_LIGHT = 0.5
const RING_LIGHT = 0.26
const CROSS_LIGHT = 0.13
const TICK_LIGHT = 0.55

/** The soft light behind the beam: how far it reaches back, and how bright it starts. */
const WEDGE_DEGREES = 40
const WEDGE_LIGHT = 0.32
const WEDGE_PEN = 3
const BEAM_LIGHT = 0.9
const MIN_BEAM = 0.6 * DEGREE
const MAX_BEAM = 30 * DEGREE
const LEAST_LIGHT = 0.02

export interface Point {
  readonly x: number
  readonly y: number
}

/** The point at a bearing and at a distance in parts of the radius. */
export const pointAt = ({ cx, cy, radius }: Scope, bearing: number, distance: number): Point => ({
  x: cx + radius * distance * Math.sin(bearing),
  y: cy - radius * distance * Math.cos(bearing),
})

function ring(list: StrokeList, scope: Scope, distance: number, pen: Pen): void {
  const radius = scope.radius * distance
  const step = 2 * Math.acos(Math.max(0, 1 - FLATNESS / Math.max(radius, 1)))
  const pieces = Math.min(120, Math.max(16, Math.ceil(TURN / step)))
  let from = pointAt(scope, 0, distance)
  for (let index = 1; index <= pieces; index += 1) {
    const to = pointAt(scope, (index / pieces) * TURN, distance)
    list.line(from.x, from.y, to.x, to.y, pen)
    from = to
  }
}

function spoke(list: StrokeList, scope: Scope, bearing: number, from: number, to: number, pen: Pen): void {
  const [a, b] = [pointAt(scope, bearing, from), pointAt(scope, bearing, to)]
  list.line(a.x, a.y, b.x, b.y, pen)
}

/** The rim with a tick every 10 degrees, the range rings and the cross. */
export function drawScale(list: StrokeList, scope: Scope): void {
  const thin = Math.max(1, scope.unit * 1.1)
  ring(list, scope, 1, { width: thin * 1.3, light: RIM_LIGHT })
  for (const cpu of RING_CPU) ring(list, scope, ringDistance(cpu), { width: thin, light: RING_LIGHT })
  for (let index = 0; index < 4; index += 1) spoke(list, scope, index * 90 * DEGREE, 0.03, 0.955, { width: thin, light: CROSS_LIGHT })
  for (let degrees = 0; degrees < 360; degrees += 10) {
    const long = degrees % 30 === 0
    spoke(list, scope, degrees * DEGREE, long ? 0.94 : 0.965, 1, { width: thin * (long ? 1.3 : 1), light: TICK_LIGHT })
  }
}

/** How many times `value` can be halved: 0 for odd numbers. */
const halvings = (value: number): number => {
  let count = 0
  for (let rest = value; rest > 0 && rest % 2 === 0; rest /= 2) count += 1
  return count
}

/** Lines side by side at the rim; towards the centre, where they would pile up, every second one ends, and again. */
function fan(list: StrokeList, scope: Scope, from: number, to: number, light: (part: number) => number): void {
  const pen = WEDGE_PEN * scope.unit
  const lines = Math.max(2, Math.ceil((Math.abs(to - from) * scope.radius) / pen))
  for (let index = lines; index >= 0; index -= 1) {
    const reach = 2 ** (halvings(index) + 1)
    const brightness = light(index / lines)
    if (brightness < LEAST_LIGHT) continue
    spoke(list, scope, from + ((to - from) * index) / lines, index === 0 || reach > lines ? 0 : 1 / reach, 1, { width: pen * 1.5, light: brightness })
  }
}

/**
 * The beam and the light it leaves behind. The beam is as wide as the way it has come since the last frame
 * (`travelled`, radians), so that it strikes every point of the tube once and the afterglow has no gaps. Its back edge
 * was struck a frame ago: `fade` tells what the tube leaves of a light the beam struck so many radians back. Without
 * it the trail shows a step for every frame.
 */
export function drawBeam(list: StrokeList, scope: Scope, angle: number, travelled: number, fade: (light: number, radians: number) => number): void {
  const width = Math.min(MAX_BEAM, Math.max(MIN_BEAM, travelled))
  const wedge = WEDGE_DEGREES * DEGREE
  fan(list, scope, angle - width, angle - width - wedge, (part) => WEDGE_LIGHT * (1 - part) ** 2)
  fan(list, scope, angle, angle - width, (part) => fade(BEAM_LIGHT, part * width))
}

/** An echo: a short stroke across its bearing, longer and thicker with its size; the smallest are dots. */
export function drawEcho(list: StrokeList, scope: Scope, bearing: number, distance: number, size: number, light: number): void {
  const { x, y } = pointAt(scope, bearing, distance)
  const width = (1.7 + 3.6 * size) * scope.unit
  const half = size * size * 7 * scope.unit
  list.line(x - half * Math.cos(bearing), y - half * Math.sin(bearing), x + half * Math.cos(bearing), y + half * Math.sin(bearing), { width, light })
}

/** Radius of the mark around a labelled echo. */
export const markRadius = (scope: Scope, size: number): number => (5 + 5 * size) * scope.unit

/** A diamond around an echo that has a label. */
export function drawMark(list: StrokeList, { x, y }: Point, radius: number, pen: Pen): void {
  list.polyline([[x, y - radius], [x + radius, y], [x, y + radius], [x - radius, y], [x, y - radius]], pen)
}
