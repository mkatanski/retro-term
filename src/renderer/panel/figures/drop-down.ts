import type { DropDownState } from '@shared/ipc'
import type { Figure, FigureInput, Plot } from './plot'

const READINGS: Readonly<Record<DropDownState, string>> = { ready: 'ABOVE EVERY APP', taken: 'THE KEY IS TAKEN', off: 'NO KEY IS SET' }

function draw(plot: Plot, ready: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 13.5)
  const [width, height] = [u * 17.6, u * 11]
  const [x, y] = [cx - width / 2, cy - height / 2 - u * 0.5]
  // A display on its foot, and the windows of other apps on it.
  s.strokes.rect(x, y, width, height, { width: 2, light: 0.9 })
  s.strokes.line(x, y + u * 0.5, x + width, y + u * 0.5, { width: 1.25, light: 0.5 })
  s.strokes.line(cx - u * 2, y + height + u * 0.9, cx + u * 2, y + height + u * 0.9, { width: 2, light: 0.7 })
  s.strokes.line(cx, y + height, cx, y + height + u * 0.9, { width: 2, light: 0.7 })
  s.strokes.rect(x + u, y + height * 0.42, width * 0.42, height * 0.46, { width: 1.25, light: 0.35 })
  s.strokes.rect(x + width * 0.55, y + height * 0.5, width * 0.36, height * 0.4, { width: 1.25, light: 0.35 })
  if (!ready) return
  // The monitor, coming down from the upper edge.
  const [w, h, top] = [width * 0.56, height * 0.5, y + u * 0.5]
  s.strokes.rect(cx - w / 2, top, w, h, { width: 2.5, light: 1.7 })
  s.strokes.rect(cx - w / 2 + u * 0.6, top + u * 0.6, w - u * 1.2, h - u * 1.9, { width: 1.5, light: 1.1 })
  for (let knob = 0; knob < 3; knob += 1) s.strokes.circle(cx - w / 2 + u * (1 + knob * 0.8), top + h - u * 0.62, u * 0.26, { width: 1.5, light: 1.1 })
  for (const side of [-1, 1]) {
    const ax = cx + side * (w / 2 + u * 0.9)
    s.strokes.line(ax, top + u * 0.5, ax, top + h, { width: 2, light: 1.4 })
    s.strokes.polyline([[ax - u * 0.35, top + h - u * 0.5], [ax, top + h], [ax + u * 0.35, top + h - u * 0.5]], { width: 2, light: 1.4 })
  }
}

/** The monitor coming down over the windows of other apps. */
export function dropDown({ machine }: FigureInput): Figure {
  return { title: 'ANY DISPLAY', reading: READINGS[machine.dropDown], draw: (plot) => { draw(plot, machine.dropDown === 'ready') } }
}
