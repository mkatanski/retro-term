import type { ChartElement } from '@shared/api'
import { sweptBy, touches, type Box } from '../box'
import { drawChart } from '../chart/draw-chart'
import { createSeries } from '../chart/series'
import { toX, toY, type Space } from '../space'
import { PLAIN_PART, type Part } from './part'
import { createSpin } from './spin'

export function createChartPart(first: ChartElement, t: number): Part {
  let element = first
  const series = createSeries()
  const spin = createSpin(first.spin, t)
  series.set(first, t)

  const boxIn = (space: Space): Box => {
    const [left, top] = [toX(space, element.at[0]), toY(space, element.at[1])]
    return { left, top, right: left + element.size[0] * space.across, bottom: top + element.size[1] * space.down }
  }

  return {
    ...PLAIN_PART,
    get element() {
      return element
    },
    become(next, now) {
      if (next.type !== 'chart') return false
      series.set(next, now)
      spin.aim(next.spin, now)
      element = next
      return true
    },
    push(values, now) {
      series.push(values, now)
      return true
    },
    isSeen(now, { space, still }) {
      const box = boxIn(space)
      const turns = spin.isTurning(still) || spin.at(now, still) !== 0
      return touches(space, turns ? sweptBy(box, (box.left + box.right) / 2, (box.top + box.bottom) / 2) : box)
    },
    draw(now, { space, still, unit }, brush) {
      const box = boxIn(space)
      brush.turn(spin.at(now, still), (box.left + box.right) / 2, (box.top + box.bottom) / 2)
      const { isStill } = drawChart(brush, element, box, series, { t: now, still, unit })
      brush.straight()
      return !isStill || spin.isTurning(still)
    },
  }
}
