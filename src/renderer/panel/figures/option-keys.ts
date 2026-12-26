import type { OptionAsAlt } from '@shared/settings'
import type { Figure, FigureInput, Plot } from './plot'
import { LIT } from './shapes'

const READINGS: Readonly<Record<OptionAsAlt, string>> = { off: 'BOTH TYPE ACCENTS', left: 'LEFT IS ALT', right: 'RIGHT IS ALT', both: 'BOTH ARE ALT' }

/** The keys beside the space bar, with their widths in units. */
const KEYS = [['opt', 3], ['cmd', 2], ['space', 6], ['cmd', 2], ['opt', 3]] as const
const [GAP, HEIGHT] = [0.4, 2.4]
const ACROSS = KEYS.reduce((sum, [, width]) => sum + width, GAP * (KEYS.length - 1))

/** The lowest row of the keyboard; above each Option key what it sends together with A. */
function draw(plot: Plot, side: OptionAsAlt): void {
  const { s, cx, cy } = plot
  const u = plot.fit(ACROSS + 1, 9)
  const top = cy + u * 0.6
  let x = cx - (ACROSS * u) / 2
  KEYS.forEach(([name, width], index) => {
    const isOption = name === 'opt'
    const isAlt = isOption && (side === 'both' || side === (index === 0 ? 'left' : 'right'))
    const pen = { width: isAlt ? 3 : 2, light: isAlt ? 1.8 : isOption ? 1 : 0.45 }
    s.strokes.rect(x, top, width * u, HEIGHT * u, pen).line(x, top + HEIGHT * u, x + width * u, top + HEIGHT * u, { ...pen, width: pen.width * 1.8 })
    if (isOption) {
      const middle = x + (width * u) / 2
      sign(plot, middle, top + (HEIGHT * u) / 2, u, pen.light)
      s.strokes.line(middle, top - u * 0.5, middle, top - u * 1.7, LIT)
      s.strokes.polyline([[middle - u * 0.45, top - u * 1.2], [middle, top - u * 1.7], [middle + u * 0.45, top - u * 1.2]], LIT)
      letter(plot, middle, top - u * 3.4, u, isAlt)
    }
    x += (width + GAP) * u
  })
}

/** The sign that is printed on the key. */
function sign({ s }: Plot, x: number, y: number, u: number, light: number): void {
  const pen = { width: 2, light }
  s.strokes.polyline([[x - u * 0.8, y - u * 0.4], [x - u * 0.3, y - u * 0.4], [x + u * 0.3, y + u * 0.4], [x + u * 0.8, y + u * 0.4]], pen)
  s.strokes.line(x + u * 0.2, y - u * 0.4, x + u * 0.8, y - u * 0.4, pen)
}

/** An A with its accent, or the plain one with the escape sign before it. */
function letter({ s }: Plot, x: number, y: number, u: number, isAlt: boolean): void {
  const at = isAlt ? x + u * 0.9 : x
  s.strokes.polyline([[at - u * 0.7, y + u * 0.9], [at, y - u * 0.9], [at + u * 0.7, y + u * 0.9]], LIT).line(at - u * 0.4, y + u * 0.3, at + u * 0.4, y + u * 0.3, LIT)
  if (isAlt) s.strokes.polyline([[x - u * 1.3, y - u * 0.5], [x - u * 0.8, y - u * 0.95], [x - u * 0.3, y - u * 0.5]], LIT)
  else s.strokes.polyline([[at + u * 0.7, y + u * 0.9], [at + u * 0.45, y + u * 1.25], [at + u * 0.85, y + u * 1.4]], LIT)
}

export function optionKeys({ settings }: FigureInput): Figure {
  return { title: 'OPTION AND A', reading: READINGS[settings.optionAsAlt], draw: (plot) => { draw(plot, settings.optionAsAlt) } }
}
