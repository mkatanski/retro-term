import type { Figure, FigureInput, Plot } from './plot'
import { tubeFront, way } from './shapes'

function draw(plot: Plot, open: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 9)
  const [w, h] = [u * 5, u * 6.4]
  const [fx, tx, top] = [cx - u * 9, cx + u * 1.4, cy - h / 2]
  // Hills under a sun, on the page of the file and on the screen.
  const hills = (x: number, y: number, width: number, height: number, light: number): void => {
    const pen = { width: 2, light }
    s.strokes.polyline([[x, y + height], [x + width * 0.35, y + height * 0.35], [x + width * 0.58, y + height * 0.75], [x + width * 0.75, y + height * 0.5], [x + width, y + height]], pen)
    s.strokes.arc(x + width * 0.75, y + height * 0.18, height * 0.13, 0, 2 * Math.PI, pen)
  }
  const fold = u * 1.4
  s.strokes.polyline([[fx + w - fold, top], [fx, top], [fx, top + h], [fx + w, top + h], [fx + w, top + fold], [fx + w - fold, top], [fx + w - fold, top + fold], [fx + w, top + fold]], { width: 2, light: 1 })
  hills(fx + u * 0.8, top + u * 2.4, w - u * 1.6, u * 3, open ? 1.2 : 0.8)
  way(s, fx + w + u * 0.6, tx - u * 0.6, cy, u, open)
  tubeFront(plot, tx, top, u * 7.6, h, u)
  if (open) hills(tx + u * 1.1, top + u * 1.2, u * 5.4, u * 4, 1.6)
}

/** The way of a picture whose file a program only names. */
export function pictureFile({ settings }: FigureInput): Figure {
  const open = settings.pictureFiles
  return { title: 'PICTURE FROM A FILE', reading: open ? 'OPEN' : 'SHUT', draw: (plot) => { draw(plot, open) } }
}
