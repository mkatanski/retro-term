import type { Figure, FigureInput, Plot } from './plot'

const LABELS = [['GUN', -8], ['COILS', -3], ['GLASS', 7.4]] as const
/** The ray that is drawn hot, of -4..4. */
const HOT_RAY = -2

function draw(plot: Plot): void {
  const { s, cx, cy, cells, compact } = plot
  const u = plot.fit(21, 16.5)
  const middle = cy - u * 0.8
  const x = (units: number): number => cx + units * u
  const [neck, face, bend] = [1.6 * u, 6.2 * u, 1.4 * u]
  const pen = { width: 2, light: 1 }
  for (const side of [-1, 1]) {
    s.strokes.polyline([[x(-9.5), middle], [x(-9.5), middle + side * neck], [x(-3.4), middle + side * neck], [x(-1.6), middle + side * neck * 1.5], [x(5.6), middle + side * face], [x(7), middle + side * face]], pen)
    // Deflection coils sit where the neck opens.
    for (let turn = 0; turn < 5; turn += 1) {
      s.strokes.line(x(-3.6 + turn * 0.55), middle + side * (neck + u * (0.5 + turn * 0.16)), x(-3.6 + turn * 0.55), middle + side * (neck + u * (2 + turn * 0.16)), { width: 2.5, light: 1.2 })
    }
  }
  const onGlass = (share: number): [number, number] => [x(7) + bend * (1 - share * share), middle + share * face]
  s.strokes.polyline(Array.from({ length: 25 }, (_, index) => onGlass(index / 12 - 1)), { width: 3.5, light: 1.7 })
  s.strokes.rect(x(-8.8), middle - neck * 0.5, 1.8 * u, neck, { width: 1.5, light: 1 })
  for (const grid of [-6.6, -6]) s.strokes.line(x(grid), middle - neck * 0.6, x(grid), middle + neck * 0.6, { width: 1.5, light: 1 })
  for (let ray = -4; ray <= 4; ray += 1) {
    const hot = ray === HOT_RAY
    s.strokes.polyline([[x(-7), middle], [x(-2.4), middle], onGlass(ray / 4.6)], { width: hot ? 2.5 : 1.25, light: hot ? 2 : 0.4 })
  }
  s.strokes.dot(...onGlass(HOT_RAY / 4.6), { width: s.heavy(0.36), light: 2 })
  if (compact) return
  const row = Math.min(cells.row + cells.rows - 1, Math.ceil((middle + face - s.y(0)) / s.ch + 0.3))
  for (const [name, at] of LABELS) plot.label(plot.colAt(x(at), name.length), row, name, { dim: true })
}

/** The tube in section, with its beam. */
export function tube({ settings }: FigureInput): Figure {
  return { title: 'TUBE', reading: `PHOSPHOR ${settings.phosphor.toUpperCase()}`, draw }
}
