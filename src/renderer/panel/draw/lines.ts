import { rowOf } from '../catalog/rows'
import { changesOf } from '../catalog/values'
import { focusedRow, linesInView, type PanelLayout } from '../layout'
import { drawerWords } from '../model/drawer-words'
import { drawDrawerBody, drawDrawerFrame, drawDrawerHead, drawerEdge } from './drawer'
import { drawList, drawWriting, KEY_LABEL_COLS } from './list'
import { drawRail, groupStarts, RAIL_GAP } from './rail'
import { CALM, columnsFor, drawKey, drawLabel, drawRow, type Columns, type RowLook } from './row'
import { shorten, type Surface } from './surface'
import type { PanelState } from '../model/state'
import type { PanelView } from './view'

/** Letters of a label in the list of the commands: the longest name fits. */
export const COMMAND_LABEL_COLS = 23

export interface DrawnLines {
  /** Screen row of the focused row and the column where its drawing ends, for the wire. */
  readonly focus: { readonly row: number; readonly end: number } | null
  /** Column right of everything drawn beside the rows. */
  readonly edge: number
}

function drawHeading(s: Surface, row: number, end: number, text: string): void {
  s.text(2, row, text, { dim: true })
  const y = s.y(row + 0.55)
  s.strokes.line(s.x(2 + text.length + 1), y, s.x(end), y, { width: 1.25, light: 0.35 })
}

/** A line of what a restore would change: `GLOW  72 > 50`. */
function drawChange(s: Surface, row: number, columns: Columns, view: PanelView, index: number, last: boolean): void {
  const changes = changesOf(view.state.settings, view.state.servers)
  const change = changes[index]
  if (change === undefined) return
  const more = changes.length - index
  if (last && more > 1) {
    s.text(columns.label, row, `AND ${more} MORE, DOWN SHOWS THEM`, { dim: true })
    return
  }
  s.text(columns.label, row, shorten(change.row.label, columns.labelCols))
  s.text(columns.control, row, shorten(`${change.from} > ${change.to}`, columns.end - columns.control))
}

/** The hot line from the drawer to the row that would lose its shortcut, through the margin left of the rows. */
function drawConflict(s: Surface, from: number, to: number): void {
  const [x, start, tip] = [s.x(-1.4), s.x(-0.5), s.x(-0.15)]
  const [y0, y1] = [s.y(from + 0.5), s.y(to + 0.5)]
  const pen = { width: 2, light: 2 }
  const head = s.ch * 0.2
  s.strokes.polyline([[start, y0], [x, y0], [x, y1], [tip, y1]], pen)
  s.strokes.polyline([[tip - head, y1 - head], [tip, y1], [tip - head, y1 + head]], pen)
}

/** The row whose drawer is open. */
const openRow = ({ recorder, restore, picker }: PanelState): string | null =>
  recorder?.row ?? picker?.row ?? (restore === null ? null : 'restore')

/** Letters a label may have: names of commands are longer than others, and keys leave the room to what they do. */
const labelColsOf = ({ page, find }: PanelState): number | undefined =>
  (find !== null ? undefined : page === 'keys' ? COMMAND_LABEL_COLS : page === 'buttons' ? KEY_LABEL_COLS : undefined)

/** The rows in view with their headings, an open drawer and the scroll scale. */
export function drawLines(s: Surface, layout: PanelLayout, view: PanelView): DrawnLines {
  const { state } = view
  const { controls, lines, offset, room } = layout
  const end = controls.cols
  const columns = columnsFor(end, labelColsOf(state))
  const words = drawerWords(state)
  const focusId = state.find === null && state.focus.kind === 'dial' ? null : focusedRow(state)?.id ?? null
  const loser = state.recorder?.mode === 'taken' && state.recorder.owner !== null ? `key:${state.recorder.owner}` : null
  const shown = linesInView(layout)
  const found: { focus: DrawnLines['focus']; drawer: number | null; loser: number | null } = { focus: null, drawer: null, loser: null }

  shown.forEach((line, index) => {
    const at = controls.row + index
    switch (line.kind) {
      case 'heading': drawHeading(s, at, end, line.text); break
      case 'change': drawChange(s, at, columns, view, line.index, shown[index + 1]?.kind !== 'change'); break
      case 'row': {
        const row = rowOf(line.id)
        if (row === undefined) break
        const opened = openRow(state) === row.id
        const look: RowLook = {
          ...CALM,
          focused: focusId === row.id,
          hovered: state.hover === row.id,
          dragged: state.drag?.row === row.id,
          framed: opened,
          typed: state.typed?.row === row.id ? state.typed.text : null,
          struck: loser === row.id,
        }
        if (loser === row.id) found.loser = at
        if (opened && words !== null && state.recorder !== null) {
          found.drawer = at
          s.area(0, at, end, 1, { kind: 'row', row: row.id, part: 'body' })
          drawLabel(s, at, columns, row.label, look, false)
          found.focus = { row: at, end: drawDrawerHead(s, at, columns, words) }
          break
        }
        if (opened) found.drawer = at
        if (opened && words !== null && state.picker?.writing != null) {
          s.area(0, at, end, 1, { kind: 'row', row: row.id, part: 'body' })
          drawLabel(s, at, columns, row.label, look, false)
          // The legend grows with the text.
          const name = drawKey(s, at, columns.control, state.picker.writing, 1.6)
          found.focus = { row: at, end: drawDrawerHead(s, at, { ...columns, control: name }, words) }
          break
        }
        const drawn = drawRow(s, at, columns, row, view, look)
        if (look.focused) found.focus = { row: at, end: drawn }
        break
      }
      default: break
    }
  })

  // An open list has a scale of its own.
  const scrolls = lines.length > room && state.picker === null
  if (found.drawer !== null) {
    const drawerLines = shown.filter((line) => line.kind === 'drawer').length
    drawDrawerFrame(s, found.drawer, drawerLines, end)
    if (words !== null) drawDrawerBody(s, found.drawer, drawerLines, columns, words, openRow(state) ?? '')
    const row = state.picker === null ? undefined : rowOf(state.picker.row)
    if (state.picker?.writing != null) drawWriting(s, found.drawer, columns, state.picker.writing)
    else if (state.picker?.asking === null && row?.kind === 'list') drawList(s, found.drawer, columns, row, state.picker, view)
    if (found.loser !== null) drawConflict(s, found.drawer + 2, found.loser)
  }
  if (scrolls) drawRail(s, end + RAIL_GAP, controls, { count: lines.length, offset, marks: groupStarts(lines) })
  const edge = scrolls ? end + 2.1 : found.drawer !== null ? drawerEdge(end) : 0
  return { focus: found.focus, edge }
}
