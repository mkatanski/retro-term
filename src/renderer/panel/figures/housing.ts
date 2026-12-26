import { computeLayout, housingAround, isThere, type Circle, type Rect, type RoundRect, type Size } from '../../chassis/layout'
import type { Pen } from '../../gpu/pictures'
import type { Figure, FigureInput, Plot } from './plot'

/** Of the monitor that is drawn: the window as it opens for the first time. */
const WINDOW: Size = { width: 1280, height: 960 }

function draw(plot: Plot, size: number, compact: boolean): void {
  const { s, cx, cy } = plot
  const k = Math.min((plot.width - plot.unit) / WINDOW.width, (plot.height - plot.unit) / WINDOW.height)
  const [left, top] = [cx - (WINDOW.width * k) / 2, cy - (WINDOW.height * k) / 2]
  // The tube stays where it is, whatever is round it.
  const layout = computeLayout(WINDOW, { mode: 'housing', size })
  const rect = ({ x, y, width, height }: Rect, pen: Pen): void => {
    s.strokes.rect(left + x * k, top + y * k, width * k, height * k, pen)
  }
  const tube = ({ x, y, width, height, radius }: RoundRect, pen: Pen): void => {
    const [x0, y0, x1, y1, r] = [left + x * k, top + y * k, left + (x + width) * k, top + (y + height) * k, radius * k]
    s.strokes.polyline([[x0 + r, y0], [x1 - r, y0], [x1, y0 + r], [x1, y1 - r], [x1 - r, y1], [x0 + r, y1], [x0, y1 - r], [x0, y0 + r], [x0 + r, y0]], pen)
  }
  tube(layout.recess, { width: 2, light: compact ? 1.7 : 0.9 })
  tube(layout.screen, { width: 1.5, light: 1.2 })
  if (compact) {
    const { x, y, width, height } = layout.body
    for (const edge of [y, y + height]) s.dashes(left + x * k, left + (x + width) * k, top + edge * k, { width: 1.25, light: 0.45 })
    for (const edge of [x, x + width]) s.strokes.line(left + edge * k, top, left + edge * k, top + height * k, { width: 1, light: 0.25 })
    return
  }
  tube(layout.body, { width: 2.5, light: 1.5 })
  const circle = (part: Circle, pen: Pen): void => {
    if (isThere(part)) s.strokes.circle(left + part.cx * k, top + part.cy * k, part.radius * k, pen)
  }
  for (const { cx: x, cy: y, radius } of [...layout.knobs, layout.phosphorSwitch.knob, layout.channelSwitch.knob]) circle({ cx: x, cy: y, radius }, { width: 1.5, light: 1.4 })
  for (const lamp of layout.leds) circle(lamp, { width: 1.5, light: 1 })
  for (const part of [layout.plate, layout.vents, layout.speaker, ...layout.keys]) if (isThere(part)) rect(part, { width: 1.25, light: 0.9 })
  // What a size of 100 would take, to compare with.
  if (size === 1 || plot.compact) return
  const { left: x, top: y, right, bottom } = housingAround(1)
  const [x0, x1] = [left + x * k, left + (WINDOW.width - right) * k]
  for (const edge of [y, WINDOW.height - bottom]) s.dashes(x0, x1, top + edge * k, { width: 1.25, light: 0.6 })
}

/** The monitor from the front, with as much round the tube as the settings give it. */
export function housing({ settings, row }: FigureInput): Figure {
  const { chassisSize, compact } = settings
  return {
    title: 'FRONT VIEW',
    reading: row === 'chassisSize' ? `${Math.round(chassisSize * 100)} PERCENT` : compact ? 'ONLY THE SCREEN' : 'WITH ITS HOUSING',
    draw: (plot) => { draw(plot, chassisSize, compact && row !== 'chassisSize') },
  }
}
