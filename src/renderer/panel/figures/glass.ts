import { scatter, type Figure, type FigureInput, type Plot } from './plot'

function draw(plot: Plot, amount: number): void {
  const { s, cx, cy } = plot
  const u = plot.fit(17, 12)
  const [halfWidth, halfHeight] = [u * 7.5, u * 5]
  const corner = u * 1.2
  const [left, right, top, bottom] = [cx - halfWidth, cx + halfWidth, cy - halfHeight, cy + halfHeight]
  const pen = { width: 2, light: 1 }
  s.strokes
    .line(left + corner, top, right - corner, top, pen).line(left + corner, bottom, right - corner, bottom, pen)
    .line(left, top + corner, left, bottom - corner, pen).line(right, top + corner, right, bottom - corner, pen)
    .arc(left + corner, top + corner, corner, Math.PI * 1.5, Math.PI * 2, pen).arc(right - corner, top + corner, corner, 0, Math.PI * 0.5, pen)
    .arc(right - corner, bottom - corner, corner, Math.PI * 0.5, Math.PI, pen).arc(left + corner, bottom - corner, corner, Math.PI, Math.PI * 1.5, pen)
  const inside = (x: number, y: number): [number, number] => [left + corner * 0.6 + x * (halfWidth * 2 - corner * 1.2), top + corner * 0.6 + y * (halfHeight * 2 - corner * 1.2)]
  for (let speck = 0; speck < Math.round(amount * 46); speck += 1) {
    s.strokes.dot(...inside(scatter(speck), scatter(speck + 0.5)), { width: 1.5 + scatter(speck + 0.25) * 2.5, light: 0.5 + scatter(speck + 0.75) * 0.7 })
  }
  for (let streak = 0; streak < Math.round(amount * 5); streak += 1) {
    const [x, y] = inside(0.1 + scatter(streak + 100) * 0.55, 0.15 + scatter(streak + 200) * 0.6)
    s.strokes.line(x, y, x + u * (2 + scatter(streak + 300) * 2.5), y - u * (0.5 + scatter(streak + 400)), { width: 1.25, light: 0.45 })
  }
  // A fingerprint: a few open rings, more of them on dirtier glass.
  const [fx, fy] = inside(0.72, 0.62)
  for (let ring = 1; ring <= Math.round(amount * 6); ring += 1) {
    const turn = ring * 0.7
    s.strokes.arc(fx, fy, u * 0.32 * ring, turn, turn + Math.PI * 1.45, { width: 1.25, light: 0.7 })
  }
}

/** The glass in front of the tube with as much dust, as many streaks and as much of a fingerprint as set. */
export function glass({ settings }: FigureInput): Figure {
  const reading = settings.glass === 0 ? 'CLEAN' : settings.glass < 0.5 ? 'A LITTLE DUST' : 'DUST, STREAKS, A FINGERPRINT'
  return { title: 'GLASS', reading, draw: (plot) => { draw(plot, settings.glass) } }
}
