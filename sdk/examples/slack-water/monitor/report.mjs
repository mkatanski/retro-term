// How do I draw numbers?
//
// With a chart: it takes the values, and finds their places by itself.
import { FAR_APART } from '../harbour/rules.mjs'

/** So high is a sweep in which ships were far apart. One without two ships has nothing at all, as in the text. */
const LOW = 0.05
const closeness = (miles) => (miles === Infinity ? 0 : Math.max(LOW, 1 - miles / FAR_APART))

/** How close ships came in each sweep, over the bars that the text has for it. */
export function reportScene({ world }, area) {
  const values = world.tally.approaches.map(closeness)
  const chart = { type: 'chart', id: 'close', kind: 'area', at: [0, 0], size: [area.cols, area.rows], values, min: 0, max: 1, grid: null }
  return { area, opaque: true, elements: [{ ...chart, capacity: Math.max(2, values.length) }] }
}
