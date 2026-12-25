import type { Figure, FigureInput, Plot } from './plot'

const SAMPLES = 60
/** How much narrower the picture gets under full load. */
const SAG = 0.12

function draw(plot: Plot, load: readonly number[], reacts: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 12)
  const [left, right] = [cx - u * 8.5, cx + u * 8.5]
  const [top, bottom] = [cy - u * 5.2, cy + u * 1.2]
  s.strokes.polyline([[left, top], [left, bottom], [right, bottom]], { width: 2, light: 0.9 })
  for (const share of [0.5, 1]) s.dashes(left, right, bottom - (bottom - top) * share, { width: 1.25, light: 0.4 })
  const shown = load.slice(-SAMPLES)
  const first = SAMPLES - shown.length
  const points = shown.map((value, index): [number, number] => [
    left + ((right - left) * (first + index)) / (SAMPLES - 1), bottom - (bottom - top) * Math.min(1, Math.max(0, value)),
  ])
  if (points.length > 1) s.strokes.polyline(points, { width: 2, light: 1.7 })
  const last = points.at(-1)
  if (last !== undefined) s.strokes.dot(last[0], last[1], { width: s.heavy(0.3), light: 2 })
  // Below it the picture as wide as the load leaves it, in the frame of its full width.
  const now = reacts ? Math.min(1, Math.max(0, shown.at(-1) ?? 0)) : 0
  const [high, low] = [cy + u * 2.4, cy + u * 5.2]
  const sag = ((right - left) * SAG * now) / 2
  s.dashes(left, right, high, { width: 1.25, light: 0.5 })
  s.dashes(left, right, low, { width: 1.25, light: 0.5 })
  s.strokes.line(left, high, left, low, { width: 1.25, light: 0.5 }).line(right, high, right, low, { width: 1.25, light: 0.5 })
  s.strokes.rect(left + sag, high, right - left - 2 * sag, low - high, { width: 2, light: 1.3 })
  for (let line = 1; line <= 3; line += 1) {
    s.strokes.line(left + sag + u * 0.8, high + ((low - high) * line) / 4, right - sag - u * (0.8 + line * 2.5), high + ((low - high) * line) / 4, { width: 2, light: 1.3 - now * 0.5 })
  }
}

/** The last minute of the machine's load as a trace, and below it the picture getting narrower. */
export function loadTrace({ settings, load }: FigureInput): Figure {
  const percent = Math.round(Math.min(1, Math.max(0, load.at(-1) ?? 0)) * 100)
  const reading = settings.loadReaction ? `LOAD ${percent} %` : `LOAD ${percent} %, NO REACTION`
  return { title: 'LOAD, LAST MINUTE', reading, draw: (plot) => { draw(plot, load, settings.loadReaction) } }
}
