import type { Figure, FigureInput, Plot } from './plot'
import { promptSign, tubeFront, writing } from './shapes'

/** Width and height of a channel, and the room between two, in units. */
const [WIDTH, HEIGHT, GAP] = [4.4, 3.4, 0.9]
/** What stands in the three channels: lines of writing, as shares. */
const CHANNELS = [[0.9, 0.6], [0.5, 0.8], [0.7, 0.4]] as const

function draw(plot: Plot, same: boolean): void {
  const { s, cx, cy } = plot
  const u = plot.fit(3 * WIDTH + 2 * GAP + 1, 2 * HEIGHT + 4.4)
  const [w, h] = [WIDTH * u, HEIGHT * u]
  const left = cx - ((3 * WIDTH + 2 * GAP) * u) / 2
  const [before, after] = [cy - u * 1.8 - h, cy + u * 1.8]
  CHANNELS.forEach((lines, index) => {
    const x = left + index * (WIDTH + GAP) * u
    const channel = (y: number, light: number, text: readonly number[]): void => {
      tubeFront(plot, x, y, w, h, u, light)
      // Its number, as so many dots.
      for (let dot = 0; dot <= index; dot += 1) s.strokes.dot(x + u * (0.95 + dot * 0.6), y + u * 0.95, { width: s.exact(u * 0.28), light: light * 1.6 })
      writing(s, x + u * 0.85, y + u * 1.75, w - u * 1.7, u * 0.7, text, { width: 2, light })
    }
    channel(before, 0.55, lines)
    if (same) channel(after, 1.1, lines)
    else if (index === 0) {
      channel(after, 1.1, [])
      promptSign(s, x + u * 0.95, after + u * 2.1, u)
    }
  })
  // Off and on again.
  s.strokes.arc(cx, cy, u * 0.8, Math.PI * 0.2, Math.PI * 1.8, { width: 2.5, light: 1.5 })
  s.strokes.line(cx, cy - u * 1.05, cx, cy - u * 0.1, { width: 2.5, light: 1.5 })
}

/** What stands in the monitor when it is switched on again. */
export function comeBack({ settings }: FigureInput): Figure {
  const same = settings.restoreChannels
  return { title: 'AFTER A RESTART', reading: same ? 'THE SAME CHANNELS' : 'ONE NEW CHANNEL', draw: (plot) => { draw(plot, same) } }
}
