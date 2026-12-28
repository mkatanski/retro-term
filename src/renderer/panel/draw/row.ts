import { legendOf } from '@shared/button-legend'
import { LEGEND_LENGTH, type ButtonAction } from '@shared/buttons'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { capsOf } from '../catalog/caps'
import { isShellGone, shellText } from '../catalog/lists'
import type { ActionRow, ButtonRow, ChoiceRow, Row, SliderRow, SwitchRow } from '../catalog/rows'
import { actionOf, actionText, changesOf, choiceIndex, factText, idleReason, isChanged, serversText, shortcutOf, sliderValue } from '../catalog/values'
import { drawCaps } from './caps'
import { placeStops, stopsEnd } from './stops'
import { shorten, type Surface } from './surface'
import type { PanelState } from '../model/state'
import type { PanelView } from './view'

/** How a row stands out right now. */
export interface RowLook {
  readonly focused: boolean
  readonly hovered: boolean
  readonly dragged: boolean
  /** Inside a drawer the heavy frame marks the row, so its label is not filled. */
  readonly framed: boolean
  /** What has been typed into the reading so far. */
  readonly typed: string | null
  /** The shortcut is about to be taken away. */
  readonly struck: boolean
}

export const CALM: RowLook = { focused: false, hovered: false, dragged: false, framed: false, typed: null, struck: false }

/** Columns of a row, counted from the left edge of the controls. */
export interface Columns {
  /** The label starts here and may have this many letters. */
  readonly label: number
  readonly labelCols: number
  readonly control: number
  /** One past the last column of the controls: P. */
  readonly end: number
}

export const LAMP_COL = 0
const READING_COLS = 7

export const columnsFor = (end: number, labelCols = 20): Columns => ({ label: 2, labelCols, control: 2 + labelCols + 2, end })

/** The lamp of a changed row: left of the label, so that a column of them can be read at a glance. */
export function drawLamp(s: Surface, col: number, row: number): void {
  s.strokes.dot(s.x(col + 0.4), s.y(row + 0.5), { width: s.heavy(0.16), light: 1.5 })
}

/** Four corners of a frame: what the pointer rests on. */
export function drawCorners(s: Surface, col: number, row: number, cols: number): void {
  const [x, y, width, height] = [s.x(col), s.y(row + 0.06), cols * s.cw, s.ch * 0.88]
  const arm = height * 0.28
  const pen = { width: 1.5, light: 0.9 }
  for (const [cx, sx] of [[x, 1], [x + width, -1]] as const) {
    for (const [cy, sy] of [[y, 1], [y + height, -1]] as const) {
      s.strokes.line(cx, cy, cx + sx * arm, cy, pen).line(cx, cy, cx, cy + sy * arm, pen)
    }
  }
}

export function drawLabel(s: Surface, row: number, { label, labelCols }: Columns, text: string, look: RowLook, faint: boolean): void {
  const [from, cols] = [label - 1, labelCols + 2]
  const shown = shorten(text, labelCols)
  if (look.focused && !look.framed) s.slab(from, row, ` ${shown}`.padEnd(cols))
  else s.text(label, row, shown, { dim: faint && !look.focused, hot: look.framed })
  if (look.hovered && !look.focused) drawCorners(s, from, row, cols)
}

/** A slider: base line with 21 ticks, a bar up to the value, a needle, and the reading. Returns where it ends. */
function drawSlider(s: Surface, line: number, { control, end }: Columns, row: SliderRow, settings: Settings, look: RowLook): number {
  const cols = end - control - READING_COLS
  const [from, to] = [s.x(control + 0.5), s.x(control + cols - 0.5)]
  const at = (value: number): number => from + ((to - from) * value) / 100
  const h = s.ch
  const top = s.y(line)
  const idle = idleReason(row, settings) !== null
  const value = sliderValue(row, settings)
  const base = top + h * 0.8
  const strong = look.focused ? 0.75 : 0.4
  if (idle) s.dashes(from, to, base, { width: 1.25, light: strong })
  else s.strokes.line(from, base, to, base, { width: 1.25, light: strong })
  for (let tick = 0; tick <= 20; tick += 1) {
    const length = tick % 10 === 0 ? 0.24 : tick % 2 === 0 ? 0.15 : 0.09
    s.strokes.line(at(tick * 5), base, at(tick * 5), base - h * length, { width: 1.25, light: strong })
  }
  const bar = top + h * 0.38
  if (value > 0) s.strokes.line(from, bar, at(value), bar, { width: s.heavy(0.15), light: look.focused ? 1.2 : idle ? 0.4 : 0.8 })
  s.strokes.line(at(value), top + h * 0.12, at(value), top + h * 0.9, { width: look.dragged ? 5 : 3, light: look.focused ? 2 : idle ? 0.7 : 1.2 })
  if (isChanged(row, settings)) s.strokes.dot(at(sliderValue(row, DEFAULT_SETTINGS)), base, { width: s.heavy(0.16), light: 1.5 })
  s.area(control, line, cols, 1, { kind: 'row', row: row.id, part: 'scale' }, { from, to })

  s.area(end - READING_COLS + 1, line, READING_COLS - 1, 1, { kind: 'row', row: row.id, part: 'reading' })
  if (look.typed !== null) s.plate(end - 4, line, `${look.typed}_`.padStart(4))
  // Whoever turns it wants to see how far, also while it shows nothing.
  else s.textRight(end, line, idle && !look.focused ? 'IDLE' : String(value), { hot: look.focused, dim: idle && !look.focused })
  return end
}

/** Where the base line of a choice runs, in row heights: below the letters, above the frames of the next row. */
const BASE_LINE = 0.87

/** Names on a scale: the chosen one in a frame, or filled under the focus; a dot marks the factory's. */
export function drawStops(s: Surface, line: number, col: number, names: readonly string[], chosen: number, factory: number, look: RowLook, idle: boolean): number {
  const stops = placeStops(names, col)
  const end = stopsEnd(stops)
  const base = s.y(line + BASE_LINE)
  const pen = { width: 1.25, light: look.focused ? 0.75 : 0.4 }
  const frame = stops[chosen]
  // The base line stops at the frame of the chosen name: it never runs under its letters.
  const parts = frame === undefined
    ? [[s.x(col - 0.5), s.x(end + 0.5)]]
    : [[s.x(col - 0.5), s.x(frame.col - 0.5)], [s.x(frame.col + frame.cols + 0.5), s.x(end + 0.5)]]
  for (const [from = 0, to = 0] of parts) {
    if (to - from < 1) continue
    if (idle) s.dashes(from, to, base, pen)
    else s.strokes.line(from, base, to, base, pen)
  }
  stops.forEach((stop, index) => {
    const name = names[index] ?? ''
    if (index !== chosen) s.text(stop.col, line, name, { dim: true })
    else if (look.focused) s.plate(stop.col, line, name)
    else {
      s.text(stop.col, line, name, { dim: idle })
      s.box(stop.col - 0.5, line, stop.cols + 1, 1, { width: 1.5, light: idle ? 0.6 : 1 })
    }
    // The factory's stop is only worth marking once another one is chosen: then nothing covers the dot.
    if (index === factory && chosen !== factory) s.strokes.dot(s.x(stop.col + stop.cols / 2), base, { width: s.heavy(0.1), light: 1.5 })
  })
  return end
}

function drawChoice(s: Surface, line: number, { control }: Columns, row: ChoiceRow, settings: Settings, look: RowLook): number {
  const end = drawStops(s, line, control, row.stops, choiceIndex(row, settings), choiceIndex(row, DEFAULT_SETTINGS), look, idleReason(row, settings) !== null)
  placeStops(row.stops, control).forEach((stop, index) => {
    s.area(stop.col - 1, line, stop.cols + 2, 1, { kind: 'stop', row: row.id, index })
  })
  return end + 0.5
}

function drawSwitch(s: Surface, line: number, { control }: Columns, row: SwitchRow, settings: Settings, look: RowLook): number {
  const on = (value: boolean): number => (value ? 1 : 0)
  const end = drawStops(s, line, control, ['OFF', 'ON'], on(settings[row.key]), on(DEFAULT_SETTINGS[row.key]), look, idleReason(row, settings) !== null)
  s.area(control - 1, line, end - control + 2, 1, { kind: 'row', row: row.id, part: 'switch' })
  return end + 0.5
}

/** A push button: an arrow and what happens. */
export function drawButton(s: Surface, col: number, line: number, text: string, focused: boolean): number {
  const label = `   ${text} `
  if (focused) s.slab(col, line, label)
  else {
    s.text(col, line, label)
    s.box(col, line, label.length, 1, { width: 2.5, light: 0.9 })
  }
  if (focused && s.hasPlates) {
    // The dark arrow is what is left out of a light, and that takes the place of the plate in this cell.
    s.text(col + 1, line, ' ')
    s.fill(s.x(col + 1) - 1, s.y(line), s.cw + 2, s.ch, s.arrowIn(col + 1, line, 'right'))
  } else s.arrow(col + 1, line, 'right', focused ? 2 : 1)
  return col + label.length
}

function drawAction(s: Surface, line: number, { control }: Columns, row: ActionRow, { settings, servers }: PanelState, look: RowLook): number {
  // With nothing to restore the row only says so.
  if (row.action === 'restore' && changesOf(settings, servers).length === 0) {
    s.text(control, line, 'NOTHING CHANGED', { hot: look.focused })
    return control + 15
  }
  // In its open drawer the question has the buttons.
  if (look.framed) return control
  const end = drawButton(s, control, line, row.button, look.focused)
  s.area(control, line, end - control, 1, { kind: 'row', row: row.id, part: 'button' })
  return end
}

/** A key as it stands on the chassis, with its legend; as wide as the longest one. Returns the column where its name starts. */
export function drawKey(s: Surface, line: number, col: number, action: ButtonAction, light: number): number {
  const legend = legendOf(action)
  const left = Math.floor((LEGEND_LENGTH - legend.length) / 2)
  // One column on, clear of the plate that lights the label.
  drawCaps(s, col + 1, line, [`${' '.repeat(left)}${legend}`.padEnd(LEGEND_LENGTH)], light)
  return col + LEGEND_LENGTH + 3
}

/** The sign of a list: it opens downwards. */
function drawOpener(s: Surface, line: number, col: number, look: RowLook): number {
  s.arrow(Math.ceil(col) + 1, line, 'down', look.focused ? 2 : 1)
  return Math.ceil(col) + 2
}
const OPENER_COLS = 3
/** Blanks and cap of the RETURN behind a text. */
const RETURN_COLS = 8

function drawChassisKey(s: Surface, line: number, { control, end }: Columns, row: ButtonRow, settings: Settings, look: RowLook): number {
  const action = actionOf(row, settings)
  const col = drawKey(s, line, control, action, look.focused ? 1.6 : 0.75)
  const room = end - col - OPENER_COLS
  if (action === null || 'command' in action) {
    const name = shorten(actionText(action), room)
    s.text(col, line, name, { hot: look.focused, dim: action === null && !look.focused })
    return drawOpener(s, line, col + name.length, look)
  }
  const { text, run } = action
  const quoted = actionText({ text, run: false }, room - 2 - (run ? RETURN_COLS : 0))
  s.text(col, line, quoted, { hot: look.focused })
  const after = col + quoted.length
  return drawOpener(s, line, run ? drawCaps(s, after + 2, line, ['RETURN'], look.focused ? 1.6 : 0.75) : after, look)
}

function drawShell(s: Surface, line: number, { control, end }: Columns, { state }: PanelView, look: RowLook): number {
  const gone = isShellGone(state.settings, state.shells)
  const name = shorten(shellText(state.settings, state.shells), end - control - OPENER_COLS - (gone ? 6 : 0))
  s.text(control, line, name, { hot: look.focused, dim: gone })
  if (gone) s.text(control + name.length + 2, line, 'GONE', { hot: true })
  return drawOpener(s, line, control + name.length + (gone ? 6 : 0), look)
}

/** How many servers are trusted. Nothing opens where there is none. */
function drawServers(s: Surface, line: number, { control }: Columns, { state: { servers } }: PanelView, look: RowLook): number {
  const text = serversText(servers)
  s.text(control, line, text, { hot: look.focused, dim: servers.length === 0 && !look.focused })
  return servers.length === 0 ? control + text.length : drawOpener(s, line, control + text.length, look)
}

/** One row: lamp, label, control. Returns the column where the last thing drawn ends. */
export function drawRow(s: Surface, line: number, columns: Columns, row: Row, view: PanelView, look: RowLook): number {
  const { settings } = view.state
  s.area(0, line, columns.end, 1, { kind: 'row', row: row.id, part: 'body' })
  if (isChanged(row, settings, view.state.servers)) drawLamp(s, LAMP_COL, line)
  const idle = idleReason(row, settings) !== null
  drawLabel(s, line, columns, row.label, look, idle || row.kind === 'info')
  switch (row.kind) {
    case 'slider': return drawSlider(s, line, columns, row, settings, look)
    case 'choice': return drawChoice(s, line, columns, row, settings, look)
    case 'switch': return drawSwitch(s, line, columns, row, settings, look)
    case 'action': return drawAction(s, line, columns, row, view.state, look)
    case 'list': {
      const end = row.key === 'shell' ? drawShell(s, line, columns, view, look)
        : row.key === 'servers' ? drawServers(s, line, columns, view, look) : drawChassisKey(s, line, columns, row, settings, look)
      s.area(columns.control - 1, line, end - columns.control + 1, 1, { kind: 'row', row: row.id, part: 'list' })
      return end
    }
    case 'info': {
      const value = shorten(factText(row, view.machine), columns.end - columns.control)
      s.text(columns.control, line, value, { hot: look.focused })
      s.area(columns.control, line, value.length, 1, { kind: 'row', row: row.id, part: 'value' })
      return columns.control + value.length
    }
    case 'shortcut': {
      const shortcut = shortcutOf(row.command, settings)
      if (shortcut === null) s.text(columns.control, line, 'NONE', { dim: !look.focused })
      const end = shortcut === null ? columns.control + 4 : drawCaps(s, columns.control, line, capsOf(shortcut), look.focused ? 1.6 : 0.75, look.struck)
      s.area(columns.control - 1, line, end - columns.control + 1, 1, { kind: 'row', row: row.id, part: 'caps' })
      return end
    }
  }
}
