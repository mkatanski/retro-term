import type { Figure, FigureInput, Plot } from './plot'

/** Half the opening of the scale, radians. */
const SWING = 0.92

function draw(plot: Plot, volume: number, heard: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(15, 9.5)
  const radius = u * 7.6
  const pivot = cy + u * 4.2
  const angle = (share: number): number => -SWING + 2 * SWING * share
  const point = (share: number, distance: number): [number, number] => [cx + distance * Math.sin(angle(share)), pivot - distance * Math.cos(angle(share))]
  s.strokes.arc(cx, pivot, radius, -SWING, SWING, { width: 1.5, light: 0.9 })
  for (let tick = 0; tick <= 20; tick += 1) {
    const major = tick % 5 === 0
    s.strokes.line(...point(tick / 20, radius), ...point(tick / 20, radius + u * (major ? 0.7 : 0.35)), { width: 1.5, light: major ? 1 : 0.6 })
  }
  // The last fifth is too loud for long: a heavy part of the scale.
  s.strokes.arc(cx, pivot, radius - u * 0.45, angle(0.8), SWING, { width: 5, light: 1.1 })
  s.strokes.line(cx, pivot, ...point(heard ? volume : 0, radius - u * 0.9), { width: 3, light: 2 })
  s.strokes.arc(cx, pivot, u * 0.9, -Math.PI / 2, Math.PI / 2, { width: 2, light: 1 })
  s.strokes.line(cx - u * 4.5, pivot, cx + u * 4.5, pivot, { width: 2, light: 1 })
}

/** A needle meter for the loudness of everything. */
export function meter({ settings }: FigureInput): Figure {
  const reading = settings.sound ? `VOLUME ${Math.round(settings.volume * 100)}` : 'SILENT'
  return { title: 'OUTPUT', reading, draw: (plot) => { draw(plot, settings.volume, settings.sound) } }
}
