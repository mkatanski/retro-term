import type { Figure, FigureInput, Plot } from './plot'

const [WIDTH, HEIGHT, GAP] = [4, 3, 1]

/** The four moments: a spot, a line, the test picture, the first text. */
function drawMoment({ s }: Plot, moment: number, x: number, y: number, u: number): void {
  const [cx, cy] = [x + (WIDTH * u) / 2, y + (HEIGHT * u) / 2]
  const hot = { width: 2, light: 1.8 }
  s.strokes.rect(x, y, WIDTH * u, HEIGHT * u, { width: 1.5, light: 0.9 })
  switch (moment) {
    case 0: s.strokes.dot(cx, cy, { width: s.exact(u * 0.5), light: 2 }); break
    case 1: s.strokes.line(x + u * 0.5, cy, x + (WIDTH - 0.5) * u, cy, hot); break
    case 2:
      s.strokes.circle(cx, cy, u * 1.1, { width: 1.5, light: 1.4 })
      for (const share of [0.25, 0.5, 0.75]) s.strokes.line(x + WIDTH * u * share, y + u * 0.3, x + WIDTH * u * share, y + (HEIGHT - 0.3) * u, { width: 1.25, light: 0.6 })
      break
    default:
      for (const [line, length] of [[0, 2.6], [1, 1.8], [2, 0.5]] as const) {
        s.strokes.line(x + u * 0.5, y + u * (0.7 + line * 0.8), x + u * (0.5 + length), y + u * (0.7 + line * 0.8), line === 2 ? { width: 4, light: 2 } : hot)
      }
  }
}

function draw(plot: Plot): void {
  const { s, cx, cy } = plot
  const inRow = plot.width >= plot.unit * 0.6 * (4 * WIDTH + 3 * GAP + 1)
  const [across, down] = inRow ? [4, 1] : [2, 2]
  const u = plot.fit(across * WIDTH + (across - 1) * GAP + 1, down * HEIGHT + (down - 1) * GAP + 1)
  const [left, top] = [cx - ((across * WIDTH + (across - 1) * GAP) * u) / 2, cy - ((down * HEIGHT + (down - 1) * GAP) * u) / 2]
  for (let moment = 0; moment < 4; moment += 1) {
    const [x, y] = [left + (moment % across) * (WIDTH + GAP) * u, top + Math.floor(moment / across) * (HEIGHT + GAP) * u]
    drawMoment(plot, moment, x, y, u)
    if (moment % across < across - 1) {
      const [ax, ay] = [x + (WIDTH + GAP / 2) * u, y + (HEIGHT * u) / 2]
      s.strokes.polyline([[ax - u * 0.2, ay - u * 0.25], [ax + u * 0.15, ay], [ax - u * 0.2, ay + u * 0.25]], { width: 1.5, light: 0.9 })
    }
  }
}

/** Four moments of the start as small screens. */
export function boot({ settings }: FigureInput): Figure {
  return { title: 'SWITCH-ON', reading: settings.bootSequence ? 'SHOWN AT EVERY START' : 'SKIPPED', draw }
}
