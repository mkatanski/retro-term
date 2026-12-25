import { legendOf } from '@shared/button-legend'
import { BUTTON_COUNT, typing, type ButtonAction } from '@shared/buttons'
import { entriesOf } from '../catalog/lists'
import { rowOf, type ButtonRow } from '../catalog/rows'
import { actionOf, actionText } from '../catalog/values'
import { shorten } from '../draw/surface'
import type { PanelState } from '../model/state'
import type { Figure, FigureInput, Plot } from './plot'

/** Width, height and distance of the keys, in units: seven columns, so that all legends stand alike above their keys. */
const [WIDTH, HEIGHT, PITCH] = [2.8, 2.6, 3.5]
/** A legend of six letters and a blank need this many columns from one key to the next. */
const LEGEND_COLS = 7

/** What the key would do if what is marked in the open list, or being written, were taken: the list can be tried by eye. */
function shownAction({ picker, settings, shells }: PanelState, row: ButtonRow): ButtonAction {
  if (picker?.row !== row.id) return actionOf(row, settings)
  if (picker.writing !== null) return typing(picker.writing.text, picker.writing.run)
  const value = entriesOf(row, settings, shells)[picker.marked]?.value
  if (value?.kind === 'action') return value.action
  const now = actionOf(row, settings)
  return now !== null && 'text' in now ? now : null
}

/** One key from above: its plate, the well round it, and its lamp. */
function drawKey({ s }: Plot, x: number, y: number, width: number, height: number, lit: boolean): void {
  const inset = width * 0.11
  s.strokes.rect(x, y, width, height, { width: 1.5, light: lit ? 1.1 : 0.4 })
  s.strokes.rect(x + inset, y + inset, width - 2 * inset, height - 2 * inset, { width: lit ? 2.5 : 1.5, light: lit ? 1.8 : 0.7 })
  s.strokes.line(x + width * 0.36, y + height * 0.72, x + width * 0.64, y + height * 0.72, { width: s.heavy(0.12), light: lit ? 2 : 0.35 })
}

/** What comes out: a line on the screen of the terminal, or the name of the command. */
function drawAnswer(plot: Plot, row: number, cols: number, action: ButtonAction): void {
  const { s } = plot
  const text = shorten(actionText(action, cols - 2), cols - 2)
  plot.label(plot.centred(text.length), row, text, { hot: action !== null, dim: action === null })
  const y = s.y(row + 0.5)
  const half = (text.length / 2 + 1.5) * s.cw
  for (const side of [-1, 1]) s.strokes.line(plot.cx + side * half, y, plot.cx + side * (cols / 2) * s.cw, y, { width: 1.5, light: 0.7 })
}

function draw(plot: Plot, actions: readonly ButtonAction[], at: number): void {
  const { s, cx, cy, cells } = plot
  const action = actions[at] ?? null
  const span = PITCH * (BUTTON_COUNT - 1) + WIDTH
  // All five where their legends fit beside each other, else the one alone.
  const all = !plot.compact && plot.fit(span + 1, 9) * PITCH >= LEGEND_COLS * s.cw - 0.01
  const u = all ? plot.fit(span + 1, 9) : plot.fit(WIDTH + 2, HEIGHT + 4)
  const top = cy - u * (all ? 2 : 1)
  const legendRow = Math.max(cells.row, Math.floor((top - s.y(0)) / s.ch) - 1)
  const left = all ? cx - (span * u) / 2 : cx - (WIDTH * u) / 2 - at * PITCH * u
  actions.forEach((one, index) => {
    if (!all && index !== at) return
    const x = left + index * PITCH * u
    const legend = legendOf(one)
    plot.label(plot.colAt(x + (WIDTH * u) / 2, legend.length), legendRow, legend, { hot: index === at, dim: index !== at })
    plot.clear(x, top, x + WIDTH * u, top + HEIGHT * u)
    drawKey(plot, x, top, WIDTH * u, HEIGHT * u, index === at)
  })
  if (plot.compact) return
  // From the key down to what it does.
  const row = Math.min(cells.row + cells.rows - 2, Math.ceil((top + HEIGHT * u - s.y(0)) / s.ch) + 1)
  const x = left + (at * PITCH + WIDTH / 2) * u
  s.strokes.polyline([[x, top + HEIGHT * u], [x, s.y(row - 0.35)], [cx, s.y(row - 0.35)], [cx, s.y(row)]], { width: 2, light: 1.3 })
  drawAnswer(plot, row, Math.min(cells.cols - 4, 36), action)
}

function reading(action: ButtonAction): string {
  if (action === null) return 'DOES NOTHING'
  return 'command' in action ? 'A COMMAND' : action.run ? 'TYPED AND RUN' : 'ONLY TYPED'
}

/** The five keys of the chassis with their legends, and what the focused one does. */
export function keyRow({ state, row: id }: FigureInput): Figure {
  const row = id === null ? undefined : rowOf(id)
  const at = row?.kind === 'list' && row.key === 'buttons' ? row.index : 0
  const actions = Array.from({ length: BUTTON_COUNT }, (_, index) => state.settings.buttons[index] ?? null)
  if (row?.kind === 'list' && row.key === 'buttons') actions[at] = shownAction(state, row)
  return { title: 'FRONT PANEL', reading: reading(actions[at] ?? null), draw: (plot) => { draw(plot, actions, at) } }
}
