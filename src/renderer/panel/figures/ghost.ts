import type { Figure, FigureInput, Plot } from './plot'

/** A window with a heading and a few lines of text: the kind of picture that stands still for hours. */
function drawPicture({ s }: Plot, x: number, y: number, u: number, light: number): void {
  if (light <= 0.02) return
  const pen = { width: 2, light }
  s.strokes.rect(x, y, u * 6, u * 7, pen)
  s.strokes.line(x, y + u * 1.4, x + u * 6, y + u * 1.4, pen)
  s.strokes.line(x + u * 0.8, y + u * 0.7, x + u * 3, y + u * 0.7, { width: 3, light })
  for (const [line, length] of [[0, 4.2], [1, 3.4], [2, 4.4], [3, 2.2]] as const) {
    s.strokes.line(x + u * 0.8, y + u * (2.5 + line * 1.1), x + u * (0.8 + length), y + u * (2.5 + line * 1.1), pen)
  }
}

function draw(plot: Plot, strength: number): void {
  const { s, cx, cy } = plot
  const u = plot.fit(16, 9.5)
  const top = cy - u * 4.2
  drawPicture(plot, cx - u * 7.2, top, u, 1.3)
  drawPicture(plot, cx + u * 1.2, top, u, strength * 0.75)
  // What is left when the picture has gone: only its frame is certain.
  s.dashes(cx + u * 1.2, cx + u * 7.2, top, { width: 1.25, light: 0.5 })
  s.dashes(cx + u * 1.2, cx + u * 7.2, top + u * 7, { width: 1.25, light: 0.5 })
  const pen = { width: 1.5, light: 1 }
  s.strokes.line(cx - u * 0.7, cy - u * 0.7, cx + u * 0.5, cy - u * 0.7, pen)
  s.strokes.polyline([[cx + u * 0.15, cy - u * 1.05], [cx + u * 0.5, cy - u * 0.7], [cx + u * 0.15, cy - u * 0.35]], pen)
}

/** A picture and, beside it, the ghost it leaves in the phosphor, as strong as set. */
export function ghost({ settings }: FigureInput): Figure {
  const reading = settings.burnIn === 0 ? 'NOTHING STAYS' : 'FULL AFTER 20 MINUTES'
  return { title: 'BURN-IN', reading, draw: (plot) => { draw(plot, settings.burnIn) } }
}
