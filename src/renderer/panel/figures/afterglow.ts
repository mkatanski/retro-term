import { decayOf } from '../../gpu/crt'
import type { Figure, FigureInput, Plot } from './plot'

const TENTH = Math.log(10)
const CHANNELS = [['R', 2.5, 1.7], ['G', 1.75, 1.1], ['B', 1.25, 0.75]] as const

function draw(plot: Plot, decay: readonly number[]): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 12)
  const [left, right, top, bottom] = [cx - u * 8.5, cx + u * 8.5, cy - u * 5, cy + u * 5]
  const span = Math.max(...decay) * TENTH * 1.35
  const x = (seconds: number): number => left + ((right - left) * seconds) / span
  const y = (light: number): number => bottom - (bottom - top) * light
  s.strokes.polyline([[left, top], [left, bottom], [right, bottom]], { width: 2, light: 0.9 })
  // The tenth of the light, down to which the time is read.
  s.dashes(left, right, y(0.1), { width: 1.25, light: 0.7 })
  decay.forEach((seconds, channel) => {
    const [name, width, light] = CHANNELS[channel] ?? CHANNELS[0]
    const points = Array.from({ length: 49 }, (_, index): [number, number] => {
      const at = (span * index) / 48
      return [x(at), y(Math.exp(-at / seconds))]
    })
    s.strokes.polyline(points, { width, light })
    s.strokes.line(x(seconds * TENTH), y(0.1), x(seconds * TENTH), bottom, { width: 1.25, light })
    if (plot.compact) return
    const row = Math.floor((top - s.y(0)) / s.ch) + 1 + channel
    const col = plot.colAt(right - u * 2, 1)
    s.strokes.line(s.x(col - 4), s.y(row + 0.5), s.x(col - 1), s.y(row + 0.5), { width, light })
    plot.label(col, row, name, { dim: channel > 0 })
    plot.hole(col - 4, row, 4, 1)
  })
}

/** Light that goes out with the beam. */
function drawNone(plot: Plot): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 12)
  const [left, right, top, bottom] = [cx - u * 8.5, cx + u * 8.5, cy - u * 5, cy + u * 5]
  s.strokes.polyline([[left, top], [left, bottom], [right, bottom]], { width: 2, light: 0.9 })
  s.strokes.polyline([[left, top], [left + 1, bottom - 2], [right, bottom - 2]], { width: 2.5, light: 1.7 })
}

/** How the light of the chosen tube dies away with these effects, one curve per colour channel. */
export function afterglow({ settings }: FigureInput): Figure {
  const decay = decayOf(settings)
  if (Math.max(...decay) === 0) return { title: 'AFTERGLOW', reading: 'NONE WHILE EFFECTS OFF', draw: (plot) => { drawNone(plot) } }
  const slowest = Math.round(Math.max(...decay) * TENTH * 1000)
  return { title: 'AFTERGLOW', reading: `${slowest} MS TO 10 %`, draw: (plot) => { draw(plot, decay) } }
}
