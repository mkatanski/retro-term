import type { Figure, FigureInput, Plot } from './plot'
import { promptSign, tubeFront, way, writing } from './shapes'

/** `tell`, two lines set in, `end tell`. */
const LINES = [0.7, 0.55, 0.45, 0.5] as const

function draw(plot: Plot, open: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 9)
  const [w, h] = [u * 6, u * 6.4]
  const [sheet, tube, top] = [cx - u * 9.2, cx + u * 1.6, cy - h / 2]
  const pen = { width: 2, light: open ? 1.4 : 0.9 }
  s.strokes.rect(sheet, top, w, h, { width: 2, light: 1 })
  LINES.forEach((share, index) => {
    const indent = index === 1 || index === 2 ? u : 0
    writing(s, sheet + u * 0.8 + indent, top + u * (1.2 + index * 1.35), w - u * 1.6, 0, [share], pen)
  })
  way(s, sheet + w + u * 0.6, tube - u * 0.6, cy, u, open)
  tubeFront(plot, tube, top, u * 7.6, h, u)
  promptSign(s, tube + u * 1.2, top + u * 1.6, u)
  if (open) writing(s, tube + u * 2.2, top + u * 1.6, u * 4, u * 1.4, [0.9, 0.6, 0.75], { width: 2, light: 1.5 })
}

/** What a script of another app wants of the channels, and whether it gets it. */
export function script({ settings, state }: FigureInput): Figure {
  const open = settings.scripting && state.hasScripting
  return { title: 'A SCRIPT GIVES ORDERS', reading: open ? 'OBEYED' : 'REFUSED', draw: (plot) => { draw(plot, open) } }
}
