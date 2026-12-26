// How a character gets from the shell to the glass, and what programs may touch on the way. Counted in cells.
import { openTube } from './tube.mjs'

const { monitor } = await openTube('signal-path')

const elements = []
const text = (x, y, words, tone = 'normal') => elements.push({ type: 'text', at: [x, y], text: words, tone })
const line = (points, light = 0.9) => elements.push({ type: 'line', points, light, width: 1.8 })
/** An arrow head that points right, down or up at the last point of a line. */
const head = ([x, y], way) => {
  const [dx, dy] = [1.3, 0.5]
  const points = { right: [[x, y], [x - dx, y - dy / 2], [x - dx, y + dy / 2]], down: [[x, y], [x - dx / 2, y - dy], [x + dx / 2, y - dy]], up: [[x, y], [x - dx / 2, y + dy], [x + dx / 2, y + dy]] }
  elements.push({ type: 'polygon', points: points[way], light: 1.2, fill: 1.2, width: 1 })
}
const arrow = (points, way) => {
  line(points)
  head(points.at(-1), way)
}

const PAD = 1.5
/** A box with a name and a line below it. The text stands in the rows `y` and `y + 1`. */
function box(x, y, wide, name, words, { light = 0.9, tone = 'bright' } = {}) {
  elements.push({ type: 'rect', at: [x, y - 0.45], size: [wide, 2.9], light, width: 1.8 })
  text(x + PAD, y, name, tone)
  text(x + PAD, y + 1, words)
  return { left: x, right: x + wide, top: y - 0.45, bottom: y + 2.45, middle: y + 1, centre: x + wide / 2 }
}
const between = (a, b) => arrow([[a.right, a.middle], [b.left, b.middle]], 'right')
const caption = (x, y, words, until) => {
  text(x, y, words, 'dim')
  line([[x + words.length + 1, y + 0.5], [until, y + 0.5]], 0.25)
}

caption(0, 0, 'MAIN PROCESS', 44)
const shell = box(0, 2, 20, 'YOUR SHELL', 'zsh, vim, ssh')
const pty = box(25, 2, 19, 'PTY', 'batched, paced')
caption(50, 0, 'THE PAGE, IN A SANDBOX', 108)
const parser = box(50, 2, 26, 'PARSER', '@xterm/headless')
const cells = box(82, 2, 26, 'CELLS', 'letters and attributes')
between(shell, pty)
between(pty, parser)
between(parser, cells)

caption(20, 7, 'WEBGPU, FRAME BY FRAME', 108)
const light = box(0, 9, 15, 'TEXT', 'glyphs')
const pictures = box(20, 9, 17, 'PICTURES', 'and scenes')
const phosphor = box(42, 9, 17, 'PHOSPHOR', 'afterglow')
const burn = box(64, 9, 15, 'BURN-IN', 'ghosts')
const glow = box(84, 9, 10, 'GLOW', 'bloom')
const glass = box(98, 9, 10, 'GLASS', 'curved', { light: 1.6 })
// From the end of the first row back to the beginning of the second.
arrow([[cells.centre, cells.bottom], [cells.centre, 5.7], [light.centre, 5.7], [light.centre, light.top]], 'down')
for (const [from, to] of [[light, pictures], [pictures, phosphor], [phosphor, burn], [burn, glow], [glow, glass]]) between(from, to)

caption(0, 13, 'THE INTERFACE FOR PROGRAMS', 108)
const program = box(0, 15, 20, 'YOUR PROGRAM', 'or: retro osd')
const socket = box(25, 15, 19, 'SOCKET', 'a token each')
const held = box(50, 15, 30, 'HELD WHILE IT RUNS', 'knobs, lamps, keys, scenes')
between(program, socket)
between(socket, held)
// What a program draws goes the same way as pictures.
arrow([[held.centre, held.top], [held.centre, 12.5], [pictures.centre, 12.5], [pictures.centre, pictures.bottom]], 'up')
text(83, 15, 'NO READING OF THE SCREEN,')
text(83, 16, 'NO TYPING, NO CLIPBOARD')

await monitor.show({ id: 'path', elements })
