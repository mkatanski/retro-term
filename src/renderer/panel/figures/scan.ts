import type { Figure, FigureInput, Plot } from './plot'

const LINES = 30

/** Where a line of the picture is lit: a disc over two hills. */
function litParts(y: number): [number, number][] {
  const parts: [number, number][] = []
  const disc = 0.2 ** 2 - (y - 0.3) ** 2
  if (disc > 0) parts.push([0.68 - Math.sqrt(disc) * 0.75, 0.68 + Math.sqrt(disc) * 0.75])
  const hill = (peak: number, x: number, width: number): void => {
    if (y > peak) parts.push([Math.max(0, x - (y - peak) * width), Math.min(1, x + (y - peak) * width)])
  }
  hill(0.45, 0.3, 0.9)
  hill(0.62, 0.72, 1.1)
  return parts
}

function draw(plot: Plot, slowly: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(15, 11)
  const [left, top, width, height] = [cx - u * 6.5, cy - u * 4.5, u * 13, u * 9]
  s.strokes.rect(left, top, width, height, { width: 1.5, light: 0.8 })
  const drawn = slowly ? Math.round(LINES * 0.56) : LINES
  for (let line = 1; line < drawn; line += 1) {
    const share = line / LINES
    for (const [from, to] of litParts(share)) {
      s.strokes.line(left + width * from + 3, top + height * share, left + width * to - 3, top + height * share, { width: 1.5, light: 0.95 })
    }
  }
  if (!slowly) return
  const y = top + (height * drawn) / LINES
  s.strokes.line(left, y, left + width, y, { width: 3, light: 2 })
}

/** A picture half drawn, with the line that is being written. */
export function scan({ settings }: FigureInput): Figure {
  return { title: 'A PICTURE ARRIVES', reading: settings.slowScan ? 'LINE BY LINE' : 'ALL AT ONCE', draw: (plot) => { draw(plot, settings.slowScan) } }
}
