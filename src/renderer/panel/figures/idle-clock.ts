import type { Figure, FigureInput, Plot } from './plot'

/** Minutes on the face. */
const FACE = 30

function draw(plot: Plot, minutes: number): void {
  const { s, cx, cy } = plot
  const u = plot.fit(13.5, 13.5)
  const radius = u * 6
  const angle = (minute: number): number => (minute / FACE) * 2 * Math.PI
  const point = (at: number, distance: number): [number, number] => [cx + distance * Math.sin(at), cy - distance * Math.cos(at)]
  s.strokes.circle(cx, cy, radius, { width: 1.5, light: 0.7 })
  for (let minute = 0; minute < FACE; minute += 1) {
    const major = minute % 5 === 0
    s.strokes.line(...point(angle(minute), radius), ...point(angle(minute), radius - u * (major ? 0.7 : 0.35)), { width: 1.5, light: major ? 1 : 0.5 })
  }
  const inner = radius - u * 1.2
  for (const [ring, light] of [[1, 0.6], [0.66, 0.35], [0.33, 0.35]] as const) s.strokes.circle(cx, cy, inner * ring, { width: 1.25, light })
  if (minutes === 0) return
  const start = angle(Math.min(minutes, FACE - 0.01))
  s.strokes.arc(cx, cy, radius, 0, start, { width: 6, light: 1.5 })
  for (let step = 0; step < 40; step += 1) {
    s.strokes.line(cx, cy, ...point(start - 0.9 + (step / 40) * 0.9, inner), { width: 1.5, light: (step / 40) ** 2 * 0.75 })
  }
  s.strokes.line(cx, cy, ...point(start, radius), { width: 3, light: 2 })
  for (const [at, distance, size] of [[start - 0.25, 0.7, 0.3], [start - 0.7, 0.45, 0.22], [start + 2.4, 0.8, 0.2], [start + 3.3, 0.5, 0.2]] as const) {
    s.strokes.dot(...point(at, inner * distance), { width: s.heavy(size), light: 1.4 })
  }
}

/** Half an hour on a face: the idle time as a heavy arc, and a sweep where it ends and the radar starts. */
export function idleClock({ settings }: FigureInput): Figure {
  const minutes = settings.idleMinutes
  return { title: 'IDLE CLOCK', reading: minutes === 0 ? 'RADAR NEVER STARTS' : `RADAR AFTER ${minutes} MIN`, draw: (plot) => { draw(plot, minutes) } }
}
