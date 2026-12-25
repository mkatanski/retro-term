import type { ArcElement, CircleElement, DotElement, LineElement, PolygonElement, Position, RectElement } from '@shared/api'
import { boxAround, type Box } from '../box'
import type { Brush } from '../brush'
import { DEGREE, TURN, drawArc } from '../curve'
import { fillCircle, fillPolygon, fillRect } from '../fill'
import { toX, toY, type Space } from '../space'

export type ShapeElement = LineElement | PolygonElement | RectElement | CircleElement | ArcElement | DotElement

/** Corners as x and y in turns, CSS px. */
export function cornersOf(points: readonly Position[], space: Space): Float64Array {
  const corners = new Float64Array(points.length * 2)
  points.forEach(([x, y], index) => {
    corners[index * 2] = toX(space, x)
    corners[index * 2 + 1] = toY(space, y)
  })
  return corners
}

function drawPath(brush: Brush, corners: Float64Array, width: number, light: number): void {
  for (let at = 2; at + 1 < corners.length; at += 2) {
    brush.stroke(corners[at - 2] ?? 0, corners[at - 1] ?? 0, corners[at] ?? 0, corners[at + 1] ?? 0, width, light)
  }
}

/** `corners` are those of a line or a polygon, empty for the others. */
export function drawShape(brush: Brush, shape: ShapeElement, corners: Float64Array, space: Space, unit: number): void {
  const { light } = shape
  const width = shape.width * unit
  switch (shape.type) {
    case 'line':
      drawPath(brush, corners, width, light)
      break
    case 'polygon': {
      if (shape.fill > 0) fillPolygon(brush, corners, unit, shape.fill)
      drawPath(brush, corners, width, light)
      const last = corners.length - 2
      brush.stroke(corners[last] ?? 0, corners[last + 1] ?? 0, corners[0] ?? 0, corners[1] ?? 0, width, light)
      break
    }
    case 'rect': {
      const [x, y, wide, tall] = [toX(space, shape.at[0]), toY(space, shape.at[1]), shape.size[0] * space.across, shape.size[1] * space.down]
      if (shape.fill > 0) fillRect(brush, x, y, wide, tall, unit, shape.fill)
      brush.stroke(x, y, x + wide, y, width, light)
      brush.stroke(x + wide, y, x + wide, y + tall, width, light)
      brush.stroke(x + wide, y + tall, x, y + tall, width, light)
      brush.stroke(x, y + tall, x, y, width, light)
      break
    }
    case 'circle': {
      const [x, y, radius] = [toX(space, shape.center[0]), toY(space, shape.center[1]), shape.radius * space.length]
      if (shape.fill > 0) fillCircle(brush, x, y, radius, unit, shape.fill)
      drawArc(brush, x, y, radius, 0, TURN, { width, light })
      break
    }
    case 'arc': {
      // More than once around is once around.
      const to = Math.min(shape.from + 360, Math.max(shape.from - 360, shape.to))
      drawArc(brush, toX(space, shape.center[0]), toY(space, shape.center[1]), shape.radius * space.length, shape.from * DEGREE, to * DEGREE, { width, light })
      break
    }
    case 'dot':
      brush.stroke(toX(space, shape.at[0]), toY(space, shape.at[1]), toX(space, shape.at[0]), toY(space, shape.at[1]), width, light)
      break
  }
}

/** The axes of its strokes lie in this box as long as it does not turn. It turns around the middle of it. */
export function boxOf(shape: ShapeElement, corners: Float64Array, space: Space): Box {
  switch (shape.type) {
    case 'line':
    case 'polygon': {
      let [left, top, right, bottom] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY]
      for (let at = 0; at < corners.length; at += 2) {
        const [x = 0, y = 0] = [corners[at], corners[at + 1]]
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
      return { left, top, right, bottom }
    }
    case 'rect': {
      const [left, top] = [toX(space, shape.at[0]), toY(space, shape.at[1])]
      return { left, top, right: left + shape.size[0] * space.across, bottom: top + shape.size[1] * space.down }
    }
    case 'circle':
    case 'arc':
      return boxAround(toX(space, shape.center[0]), toY(space, shape.center[1]), shape.radius * space.length)
    case 'dot':
      return boxAround(toX(space, shape.at[0]), toY(space, shape.at[1]), 0)
  }
}

/** Nobody could see these turn. */
export const isRound = ({ type }: ShapeElement): boolean => type === 'circle' || type === 'dot'
