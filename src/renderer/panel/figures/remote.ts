import type { Figure, FigureInput, Plot } from './plot'
import { promptSign, questionMark, tubeFront } from './shapes'

/** Units of the server. */
const DRAWERS = 4
/** The way there is long: so many dashes of it are drawn. */
const DASHES = 5

/** A cabinet in a room far away: drawers one above the other, each with a slot and a lamp. */
function server(plot: Plot, x: number, y: number, width: number, height: number, u: number, isHeard: boolean): void {
  const { s } = plot
  s.strokes.rect(x, y, width, height, { width: 2, light: 1 })
  plot.clear(x, y, x + width, y + height)
  const pitch = height / DRAWERS
  for (let index = 0; index < DRAWERS; index += 1) {
    const middle = y + (index + 0.5) * pitch
    if (index > 0) s.strokes.line(x, y + index * pitch, x + width, y + index * pitch, { width: 1.25, light: 0.5 })
    s.strokes.line(x + u * 0.7, middle, x + width - u * 1.6, middle, { width: 1.5, light: 0.6 })
    // The drawer with the program is the one that is lit.
    s.strokes.dot(x + width - u * 0.8, middle, { width: s.exact(u * 0.42), light: index === 1 && isHeard ? 2 : 0.5 })
  }
}

/** The line between the two. What is refused does not get as far as the monitor. */
function line(plot: Plot, from: number, to: number, y: number, u: number, isHeard: boolean): void {
  const { s } = plot
  const pen = { width: 2.5, light: isHeard ? 1.7 : 1 }
  const end = isHeard ? to : to - u * 1.9
  const dash = (end - from) / (DASHES * 2 - 1)
  for (let index = 0; index < DASHES; index += 1) s.strokes.line(from + index * 2 * dash, y, from + (index * 2 + 1) * dash, y, pen)
  if (isHeard) {
    s.strokes.polyline([[to - u * 0.6, y - u * 0.5], [to, y], [to - u * 0.6, y + u * 0.5]], pen)
    return
  }
  const [x, r] = [to - u * 0.9, u * 0.55]
  for (const side of [-1, 1]) s.strokes.line(x - r, y - side * r, x + r, y + side * r, { width: s.heavy(0.13), light: 1.8 })
}

/** What becomes of it: the user is asked, it comes in without a word, or it does not get as far as the monitor. */
type Reception = 'asked' | 'welcome' | 'refused'

/** The list on which the server stands: its line has a mark. */
function list(plot: Plot, x: number, y: number, u: number): void {
  const { s } = plot
  s.strokes.rect(x, y, u * 3, u * 2.4, { width: 1.5, light: 0.9 })
  for (const [index, light] of [0.6, 1.7, 0.6].entries()) s.strokes.line(x + u * 1.1, y + u * (0.55 + index * 0.65), x + u * 2.5, y + u * (0.55 + index * 0.65), { width: light > 1 ? 2.5 : 1.25, light })
  s.strokes.polyline([[x + u * 0.35, y + u * 1.2], [x + u * 0.55, y + u * 1.4], [x + u * 0.85, y + u * 0.95]], { width: 2, light: 1.7 })
  plot.clear(x, y, x + u * 3, y + u * 2.4)
}

function draw(plot: Plot, reception: Reception): void {
  const { s, cx, cy } = plot
  const u = plot.fit(19, 9)
  const [w, h] = [u * 4.2, u * 6.4]
  const [far, tube, top] = [cx - u * 9.2, cx + u * 1.6, cy - h / 2]
  const isHeard = reception !== 'refused'
  const wayY = top + h * (1.5 / DRAWERS)
  server(plot, far, top, w, h, u, isHeard)
  line(plot, far + w + u * 0.6, tube - u * 0.6, wayY, u, isHeard)
  tubeFront(plot, tube, top, u * 7.6, h, u)
  if (reception === 'refused') {
    promptSign(s, tube + u * 1.2, top + u * 1.6, u)
    return
  }
  if (reception === 'welcome') {
    // Its light is on already.
    const [x, y, r] = [tube + u * 3.8, cy, u * 2.1]
    for (const [share, light] of [[1, 1.2], [0.5, 0.6]] as const) s.strokes.circle(x, y, r * share, { width: 1.5, light })
    s.strokes.line(x, y, x + r * 0.71, y - r * 0.71, { width: 2.5, light: 1.8 })
    s.strokes.dot(x - r * 0.4, y - r * 0.3, { width: s.exact(u * 0.4), light: 1.8 })
    list(plot, (far + w + tube) / 2 - u * 1.5, wayY + u * 1.1, u)
    return
  }
  // The question, and its answers: the first is a yes.
  questionMark(s, tube + u * 3.8, top + u * 1.7, u * 0.75)
  for (const [index, light] of [1.7, 0.7].entries()) s.strokes.rect(tube + u * (1.2 + index * 2.8), top + u * 4.4, u * 2.4, u * 1.1, { width: light > 1 ? 2.5 : 1.5, light })
}

const TITLE = 'A PROGRAM FAR AWAY'

/** A program on another machine that would like to have the monitor. */
export function remote({ settings }: FigureInput): Figure {
  const { api, remotePrograms } = settings
  const [reading, reception]: readonly [string, Reception] = !api || remotePrograms === 'off' ? ['REFUSED', 'refused'] : remotePrograms === 'ask' ? ['ASKS FIRST', 'asked'] : ['FROM THE LIST ONLY', 'welcome']
  return { title: TITLE, reading, draw: (plot) => { draw(plot, reception) } }
}

/** One on a server that is trusted. */
export function trustedServer({ settings, state }: FigureInput): Figure {
  const isLetIn = settings.api && settings.remotePrograms !== 'off'
  if (state.servers.length > 0) return { title: TITLE, reading: isLetIn ? 'COMES IN' : 'REFUSED', draw: (plot) => { draw(plot, isLetIn ? 'welcome' : 'refused') } }
  // Then it is with all servers as REMOTE PROGRAMS says.
  return { title: TITLE, reading: 'NOBODY IS TRUSTED', draw: (plot) => { draw(plot, isLetIn && settings.remotePrograms === 'ask' ? 'asked' : 'refused') } }
}
