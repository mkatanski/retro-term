import type { SceneElement } from '@shared/api'
import { sweptBy, touches, type Box } from '../box'
import type { Space } from '../space'
import { boxOf, cornersOf, drawShape, isRound, type ShapeElement } from './draw-shape'
import { PLAIN_PART, type Part } from './part'
import { createSpin } from './spin'

const isShape = (element: SceneElement, type: ShapeElement['type']): element is ShapeElement => element.type === type

interface Fitted {
  readonly space: Space
  readonly corners: Float64Array
  readonly box: Box
  readonly middle: readonly [number, number]
}

export function createShapePart(first: ShapeElement, t: number): Part {
  let element = first
  const spin = createSpin(first.spin, t)
  /** Where its corners and its middle are, as long as neither it nor the space changes. */
  let fitted: Fitted | null = null

  const fit = (space: Space): Fitted => {
    if (fitted?.space === space) return fitted
    const corners = 'points' in element ? cornersOf(element.points, space) : new Float64Array(0)
    const box = boxOf(element, corners, space)
    return fitted = { space, corners, box, middle: [(box.left + box.right) / 2, (box.top + box.bottom) / 2] }
  }

  return {
    ...PLAIN_PART,
    get element() {
      return element
    },
    become(next, now) {
      if (!isShape(next, element.type)) return false
      spin.aim(next.spin, now)
      element = next
      fitted = null
      return true
    },
    isSeen(now, { space, still }) {
      const { box, middle } = fit(space)
      const turns = !isRound(element) && (spin.isTurning(still) || spin.at(now, still) !== 0)
      return touches(space, turns ? sweptBy(box, middle[0], middle[1]) : box)
    },
    draw(now, { space, still, unit }, brush) {
      const { corners, middle } = fit(space)
      const turns = !isRound(element)
      if (turns) brush.turn(spin.at(now, still), middle[0], middle[1])
      drawShape(brush, element, corners, space, unit)
      brush.straight()
      return turns && spin.isTurning(still)
    },
  }
}
