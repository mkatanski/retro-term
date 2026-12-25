import type { Figure, Plot } from './plot'

const TURNS = 40
/** How far the field reaches left and right of the middle, in inner radii: its first swing stays clear of the coil. */
const REACH = 0.78

function draw(plot: Plot): void {
  const { s, cx, cy } = plot
  const u = plot.fit(13, 12.5)
  const [inner, outer] = [u * 4.6, u * 5.6]
  s.strokes.circle(cx, cy, inner, { width: 1.5, light: 0.8 }).circle(cx, cy, outer, { width: 1.5, light: 0.8 })
  for (let turn = 0; turn < TURNS; turn += 1) {
    const angle = (turn / TURNS) * 2 * Math.PI
    const [dx, dy] = [Math.cos(angle + 0.12), Math.sin(angle + 0.12)]
    s.strokes.line(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner, cx + dx * outer, cy + dy * outer, { width: 1.5, light: 1.1 })
  }
  // The field it leaves: strong at first, swinging to and fro, gone after a moment.
  const points = Array.from({ length: 97 }, (_, index): [number, number] => {
    const share = index / 96
    return [cx + (share * 2 - 1) * inner * REACH, cy - Math.sin(share * Math.PI * 11) * Math.exp(-share * 3.4) * inner * 0.6]
  })
  s.strokes.line(cx - inner * REACH, cy, cx + inner * REACH, cy, { width: 1.25, light: 0.45 })
  s.strokes.polyline(points, { width: 2, light: 1.7 })
}

/** The degaussing coil round the tube and its dying field. */
export function coil(): Figure {
  return { title: 'DEGAUSS COIL', reading: 'COIL READY', draw }
}
