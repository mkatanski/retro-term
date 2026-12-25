import type { EffectLevel } from '@shared/settings'
import type { Figure, FigureInput, Plot } from './plot'

/** How much the glass bends the picture, and how many lines of the raster show. */
const LEVELS: Readonly<Record<EffectLevel, { readonly bend: number; readonly lines: number; readonly reading: string }>> = {
  off: { bend: 0, lines: 0, reading: 'FLAT, STEADY, CRISP' },
  subtle: { bend: 0.07, lines: 12, reading: 'CURVED, FEW LINES' },
  full: { bend: 0.16, lines: 26, reading: 'CURVED, LINED, ALIVE' },
}
const STEPS = 24

function draw(plot: Plot, level: EffectLevel): void {
  const { s, cx, cy } = plot
  const u = plot.fit(17, 12)
  const { bend, lines } = LEVELS[level]
  const [halfWidth, halfHeight] = [u * 7.5, u * 5]
  // Edges keep their middles and the corners are pulled in, as on a bulging tube.
  const at = (x: number, y: number): [number, number] => {
    const pull = (1 - bend * (x * x + y * y)) / (1 - bend)
    return [cx + x * halfWidth * pull, cy + y * halfHeight * pull]
  }
  const curve = (from: readonly [number, number], to: readonly [number, number]): [number, number][] =>
    Array.from({ length: STEPS + 1 }, (_, step) => at(from[0] + ((to[0] - from[0]) * step) / STEPS, from[1] + ((to[1] - from[1]) * step) / STEPS))
  for (let line = 1; line < lines; line += 1) {
    const y = -1 + (2 * line) / lines
    s.strokes.polyline(curve([-1, y], [1, y]), { width: 1.25, light: 0.3 })
  }
  for (let line = -4; line <= 4; line += 1) {
    const edge = Math.abs(line) === 4
    s.strokes.polyline(curve([line / 4, -1], [line / 4, 1]), { width: edge ? 2 : 1.5, light: edge ? 1.3 : 0.8 })
  }
  for (let line = -3; line <= 3; line += 1) {
    const edge = Math.abs(line) === 3
    s.strokes.polyline(curve([-1, line / 3], [1, line / 3]), { width: edge ? 2 : 1.5, light: edge ? 1.3 : 0.8 })
  }
}

/** A raster grid on the glass, bent and lined as the level says. */
export function raster({ settings }: FigureInput): Figure {
  return { title: 'RASTER', reading: LEVELS[settings.effects].reading, draw: (plot) => { draw(plot, settings.effects) } }
}
