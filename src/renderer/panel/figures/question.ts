import type { Figure, FigureInput, Plot } from './plot'

/** Share of the running job that is done: the question comes in the middle of it. */
const DONE = 0.62

function draw(plot: Plot, asks: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(18, 11.5)
  const [width, height] = [u * 14, u * 8.6]
  const [x, y] = [cx - width / 2 - u, cy - height / 2 - u * 0.6]
  const [qx, qy, w, h] = [cx - u * 3, cy - u * 0.8, u * 11, u * 5.6]
  // A channel with a job that runs, and the cross that closes it. Its frame ends where the question lies over it.
  const [right, bottom] = [x + width, y + height]
  if (asks) s.strokes.polyline([[qx, bottom], [x, bottom], [x, y], [right, y], [right, qy]], { width: 2, light: 0.9 })
  else s.strokes.rect(x, y, width, height, { width: 2, light: 0.5 })
  s.strokes.line(x, y + u * 1.3, x + width, y + u * 1.3, { width: 1.25, light: 0.5 })
  const [bx, by] = [x + width - u * 0.75, y + u * 0.65]
  for (const side of [-1, 1]) s.strokes.line(bx - u * 0.3, by - side * u * 0.3, bx + u * 0.3, by + side * u * 0.3, { width: 2.5, light: 1.8 })
  const [from, to, line] = [x + u, x + width - u, y + u * 2.6]
  s.strokes.rect(from, line, to - from, u * 0.9, { width: 1.25, light: 0.6 })
  s.strokes.line(from + u * 0.45, line + u * 0.45, from + (to - from) * DONE, line + u * 0.45, { width: s.exact(u * 0.55), light: asks ? 0.9 : 0.4 })
  if (!asks) {
    // It goes, whatever it was doing.
    for (const side of [-1, 1]) s.strokes.line(x, cy - u * 0.6 - (side * height) / 2, x + width, cy - u * 0.6 + (side * height) / 2, { width: 2, light: 1.2 })
    return
  }
  plot.clear(qx, qy, qx + w, qy + h)
  s.strokes.rect(qx, qy, w, h, { width: 2.5, light: 1.7 })
  // A question mark, and an answer that is chosen beside one that is not.
  const [mx, my, r] = [qx + u * 1.9, qy + u * 1.75, u * 0.75]
  s.strokes.arc(mx, my, r, -Math.PI * 0.5, Math.PI * 0.85, { width: 2.5, light: 1.7 })
  s.strokes.line(mx, my + r * 0.9, mx, my + r * 1.7, { width: 2.5, light: 1.7 })
  s.strokes.dot(mx, my + r * 2.5, { width: s.exact(u * 0.35), light: 1.8 })
  for (const [index, words] of [6.6, 4.6].entries()) s.strokes.line(qx + u * 3.6, qy + u * (1.3 + index * 1.1), qx + u * (3.6 + words), qy + u * (1.3 + index * 1.1), { width: 1.5, light: 0.7 })
  s.strokes.rect(qx + u * 3.6, qy + u * 3.6, u * 3, u * 1.2, { width: 2.5, light: 1.7 })
  s.strokes.rect(qx + u * 7.2, qy + u * 3.6, u * 3, u * 1.2, { width: 1.5, light: 0.6 })
}

/** A job that would be lost, and whether somebody is asked. */
export function question({ settings }: FigureInput): Figure {
  const asks = settings.confirmClose
  return { title: 'A JOB IS RUNNING', reading: asks ? 'ASKS FIRST' : 'CLOSES AT ONCE', draw: (plot) => { draw(plot, asks) } }
}
