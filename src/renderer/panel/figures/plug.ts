import type { Figure, FigureInput, Plot } from './plot'

/** Places of the pins above and below the middle, in units. */
const PINS = [-1.1, 0, 1.1] as const
const PIN = 1.5

function draw(plot: Plot, joined: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 8)
  const pen = { width: 2, light: 1 }
  const gap = joined ? 0 : u * 2.6
  const [socket, plug] = [cx + gap / 2, cx - gap / 2]
  // The socket belongs to the monitor and has its lamp, the plug to the program.
  s.strokes.rect(socket, cy - u * 2.4, u * 3.2, u * 4.8, pen)
  s.strokes.line(socket + u * 3.2, cy, cx + u * 9, cy, { width: 2.5, light: 1 })
  s.strokes.polyline([[plug, cy - u * 2], [plug - u * 2.6, cy - u * 2], [plug - u * 3.6, cy - u * 0.7], [plug - u * 3.6, cy + u * 0.7], [plug - u * 2.6, cy + u * 2], [plug, cy + u * 2], [plug, cy - u * 2]], pen)
  s.strokes.line(plug - u * 3.6, cy, cx - u * 9, cy, { width: 2.5, light: 1 })
  for (const pin of PINS) {
    const y = cy + pin * u
    s.strokes.line(plug, y, plug + u * PIN, y, { width: s.exact(u * 0.28), light: 1.5 })
    // Its hole: a dark one shows while nothing is in it.
    if (!joined) s.strokes.line(socket + u * 0.3, y, socket + u * PIN, y, { width: 1.25, light: 0.5 })
  }
  s.strokes.dot(socket + u * 2.5, cy - u * 1.6, { width: s.exact(u * 0.5), light: joined ? 2 : 0.35 })
  if (!joined) return
  // Words go both ways along the cable.
  for (const [at, direction] of [[-7, 1], [-5.2, 1], [5.2, -1], [7, -1]] as const) {
    const x = cx + at * u
    s.strokes.polyline([[x - direction * u * 0.35, cy - u * 0.8], [x, cy - u * 1.15], [x - direction * u * 0.35, cy - u * 1.5]], { width: 2, light: 1.4 })
  }
}

/** The plug of the program interface, in its socket or beside it. */
export function plug({ settings }: FigureInput): Figure {
  return { title: 'PROGRAM INTERFACE', reading: settings.api ? 'PLUGGED IN' : 'UNPLUGGED', draw: (plot) => { draw(plot, settings.api) } }
}
