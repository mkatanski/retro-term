import { entriesOf, isShellGone } from '../catalog/lists'
import { rowOf } from '../catalog/rows'
import { baseName } from '../catalog/values'
import { shorten, shortenPath } from '../draw/surface'
import type { PanelState } from '../model/state'
import type { Figure, FigureInput, Plot } from './plot'

/** The sign a shell waits behind when nobody has told it another. */
const SIGNS: Readonly<Record<string, string>> = { zsh: '%', fish: '>', csh: '%', tcsh: '>', nu: '>', pwsh: '>' }

/** Letters of a path that fit beside the title of every field that has one. */
const PATH_COLS = 30

interface Shown {
  readonly path: string
  readonly gone: boolean
}

/** The shell a new channel would get if the marked entry of the open list were taken. */
function shownShell({ settings, shells, picker }: PanelState): Shown {
  const system = shells?.system ?? ''
  const row = picker === null ? undefined : rowOf(picker.row)
  const value = row?.kind === 'list' ? entriesOf(row, settings, shells)[picker?.marked ?? -1]?.value : undefined
  const chosen = value?.kind === 'shell' ? value.path : settings.shell
  return { path: chosen === '' ? system : chosen, gone: isShellGone({ ...settings, shell: chosen }, shells) }
}

function draw(plot: Plot, { path, gone }: Shown): void {
  const { s, cx, cy, cells, compact } = plot
  const u = plot.fit(compact ? 6 : 17, compact ? 5 : 11)
  const [width, height] = compact ? [u * 5.4, u * 4.4] : [u * 15, u * 9.5]
  const [x, y] = [cx - width / 2, cy - height / 2]
  s.strokes.rect(x, y, width, height, { width: 2, light: 0.9 })
  const inset = u * 0.5
  s.strokes.rect(x + inset, y + inset, width - 2 * inset, height - 2 * inset, { width: 1.25, light: 0.45 })
  plot.clear(x, y, x + width, y + height)
  const name = baseName(path)
  const sign = SIGNS[name] ?? '$'
  const cols = Math.floor((width - 4 * inset) / s.cw)
  const word = compact || name === '' ? sign : `${shorten(name, cols - 4)} ${sign}`
  const col = compact ? plot.colAt(cx, word.length + 2) : Math.ceil((x + 2 * inset - s.x(0)) / s.cw)
  const row = compact ? Math.round((cy - s.y(0)) / s.ch - 0.5) : Math.min(cells.row + cells.rows - 1, Math.ceil((y + 2 * inset - s.y(0)) / s.ch))
  s.text(col, row, word, { hot: !gone, dim: gone })
  if (!gone) s.slab(col + word.length + 1, row, ' ')
  else s.strokes.line(s.x(col - 0.5), s.y(row + 0.5), s.x(col + word.length + 0.5), s.y(row + 0.5), { width: 2.5, light: 1.8 })
}

/** The first line of a new channel. */
export function prompt({ state }: FigureInput): Figure {
  const shown = shownShell(state)
  const { path, gone } = shown
  // Before main has said which one it is, that of the system has no path.
  const reading = gone ? 'NOT FOUND' : path === '' ? 'SHELL OF THE SYSTEM' : shortenPath(path, PATH_COLS)
  return { title: 'NEW CHANNEL', reading, draw: (plot) => { draw(plot, shown) } }
}
