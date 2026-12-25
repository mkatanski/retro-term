import type { Settings } from '@shared/settings'
import type { Figure, FigureInput, Plot } from './plot'

function draw(plot: Plot, { sound, volume, hum, keyClicks }: Settings): void {
  const { s, cy, unit } = plot
  const [left, right] = [plot.left + unit * 0.5, plot.right - unit * 0.5]
  const height = Math.min(plot.height * 0.42, unit * 6)
  s.strokes.line(left, cy, right, cy, { width: 1.5, light: 0.45 })
  const points: [number, number][] = []
  for (let x = left; x <= right; x += 1.5) {
    const t = (x - left) / unit
    const mains = Math.sin((t * Math.PI) / 3.5) * 0.75 + Math.sin((t * Math.PI * 3) / 3.5 + 0.6) * 0.18
    const since = (t + 4) % 9
    const click = keyClicks ? Math.exp(-since * 2.4) * Math.sin(since * 22) * 1.1 : 0
    points.push([x, cy - (sound ? height * volume * (mains * hum + click * 0.8) : 0)])
  }
  s.strokes.polyline(points, { width: 2, light: 1.4 })
}

function reading({ sound, volume, hum, keyClicks }: Settings): string {
  if (!sound || volume === 0) return 'SILENT'
  if (hum > 0) return keyClicks ? 'HUM AND KEY CLICKS' : 'HUM'
  return keyClicks ? 'KEY CLICKS' : 'SILENT'
}

/** What the loudspeaker gets: hum and clicks at the present level, a flat line when off. */
export function loudspeaker({ settings }: FigureInput): Figure {
  return { title: 'LOUDSPEAKER', reading: reading(settings), draw: (plot) => { draw(plot, settings) } }
}
