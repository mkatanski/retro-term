import type { GaugeElement } from '@shared/api'
import { boxAround, touches } from '../box'
import { splitText } from '../letters'
import { createFollower } from '../motion'
import { toX, toY } from '../space'
import { drawGauge } from './draw-gauge'
import { PLAIN_PART, type Part } from './part'
import { createSpin } from './spin'

/** The spring of the needle: it swings past its value once, and a little. */
const PACE = 9
const DAMPING = 0.6
/** The label stands this far below the middle, in parts of the radius. */
const LABEL_DOWN = 0.62

const partOf = ({ value, min, max }: GaugeElement): number => Math.min(1, Math.max(0, (value - min) / (max - min)))

export function createGaugePart(first: GaugeElement, t: number): Part {
  let element = first
  let version = 0
  const needle = createFollower(partOf(first), PACE, DAMPING)
  const spin = createSpin(first.spin, t)

  return {
    ...PLAIN_PART,
    get element() {
      return element
    },
    get letterVersion() {
      return version
    },
    become(next, now) {
      if (next.type !== 'gauge') return false
      const { label, center, radius } = element
      if (next.label !== label || next.radius !== radius || next.center[0] !== center[0] || next.center[1] !== center[1]) version += 1
      needle.aim(partOf(next), now)
      spin.aim(next.spin, now)
      element = next
      return true
    },
    isSeen: (_t, { space }) => touches(space, boxAround(toX(space, element.center[0]), toY(space, element.center[1]), element.radius * space.length)),
    letter(_t, { space, metrics }, board) {
      const cells = splitText(element.label)
      if (cells.length === 0) return []
      const { center, radius } = element
      const middle = (toX(space, center[0]) - metrics.originX) / metrics.cellWidth
      const row = Math.floor((toY(space, center[1]) + radius * space.length * LABEL_DOWN - metrics.originY) / metrics.cellHeight)
      const run = { col: Math.round(middle - cells.length / 2), row, cells, flags: 0 }
      board.take(run.col, run.row, cells.length)
      return [run]
    },
    draw(now, { space, still, unit }, brush) {
      const { center, radius, ticks, light, width } = element
      const [cx, cy] = [toX(space, center[0]), toY(space, center[1])]
      brush.turn(spin.at(now, still), cx, cy)
      drawGauge(brush, { cx, cy, radius: radius * space.length, ticks, light, width, unit }, still ? needle.target : needle.at(now))
      brush.straight()
      return !still && (!needle.isStill(now, 1) || spin.isTurning(still))
    },
  }
}
