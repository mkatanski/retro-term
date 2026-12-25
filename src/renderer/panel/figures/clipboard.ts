import type { Figure, FigureInput, Plot } from './plot'

/** Lengths of the written lines, as shares. */
const LINES = [0.8, 0.55, 0.7] as const

function draw(plot: Plot, open: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 10)
  const [w, h] = [u * 6.2, u * 7]
  // Left the program on its screen, right the clipboard.
  const [px, bx, top] = [cx - u * 9, cx + u * 2.8, cy - h / 2]
  s.strokes.rect(px, top + u * 0.8, w, h - u * 1.6, { width: 2, light: 1 })
  s.strokes.line(px, top + u * 1.7, px + w, top + u * 1.7, { width: 1.25, light: 0.5 })
  s.strokes.rect(bx, top, w, h, { width: 2, light: 1 })
  s.strokes.rect(bx + w * 0.3, top - u * 0.55, w * 0.4, u * 1.1, { width: 2, light: 1 })
  LINES.forEach((share, index) => {
    const row = u * (1.3 + index * 0.95)
    const text = { width: 2, light: open ? 1.4 : 0.8 }
    s.strokes.line(px + u * 0.7, top + u * 1.3 + row, px + u * 0.7 + (w - u * 1.4) * share, top + u * 1.3 + row, text)
    // What was copied stands on the clipboard, or it stays empty.
    if (open) s.strokes.line(bx + u * 0.7, top + u * 0.8 + row, bx + u * 0.7 + (w - u * 1.4) * share, top + u * 0.8 + row, text)
  })
  const [from, to] = [px + w + u * 0.6, bx - u * 0.6]
  const stop = (from + to) / 2
  const tip = open ? to : stop - u * 0.4
  s.strokes.line(from, cy, tip, cy, { width: 2.5, light: 1.7 })
  s.strokes.polyline([[tip - u * 0.6, cy - u * 0.5], [tip, cy], [tip - u * 0.6, cy + u * 0.5]], { width: 2.5, light: 1.7 })
  if (!open) s.strokes.line(stop, cy - u * 1.8, stop, cy + u * 1.8, { width: s.heavy(0.16), light: 1.8 })
}

/** The way from a program to the clipboard; there is none back. */
export function clipboard({ settings }: FigureInput): Figure {
  const open = settings.clipboardWrite
  return { title: 'PROGRAM TO CLIPBOARD', reading: open ? 'OPEN' : 'SHUT', draw: (plot) => { draw(plot, open) } }
}
