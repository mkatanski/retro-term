// The monitor explains its own front: a label on the tube for each control, with a line that ends right next to it.
// Where the controls are nobody tells a program, so pictures.mjs works it out and passes it on.
import { openTube, write } from './tube.mjs'

const { monitor, cell, width, height, options: { leads, keys } } = await openTube('panel')
const line = (points) => ({ type: 'line', points, light: 0.8, width: 1.8 })
await monitor.show({
  id: 'panel',
  view: [width, height],
  elements: [
    ...leads.flatMap(({ points }) => [line(points), { type: 'dot', at: points.at(-1), width: 7, light: 1.6 }]),
    line(keys.points),
  ],
})

for (const { text, row, points, side } of leads) {
  const column = points[0][0] / cell.width
  write(row + 1, side === 'left' ? column + 2 : column - text.length, text)
}
const middle = (keys.points[0][0] + keys.points.at(-1)[0]) / 2 / cell.width
write(keys.row + 1, middle - keys.text.length / 2 + 1, keys.text)
