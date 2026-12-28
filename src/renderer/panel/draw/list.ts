import { chosenEntry, entriesOf, type Entry } from '../catalog/lists'
import type { ListRow } from '../catalog/rows'
import { listInView } from '../layout'
import type { PickerState, WritingState } from '../model/state'
import { drawRail } from './rail'
import { CALM, drawLabel, drawStops, type Columns } from './row'
import { shorten, shortenPath, type Surface } from './surface'
import { dayText } from '../catalog/values'
import type { PanelView } from './view'

/** The scroll scale of a list stands inside of its drawer, this far from the right end. */
const RAIL_INSET = 0.9
/** Columns at the right end that the names of the groups leave to it. */
const RAIL_COLS = 2

/** The longest day, `28 DEC 2026`, and the blanks before it. */
const DAY_COLS = dayText('2026-12-28').length + 2

/** Where the second column starts: right of the longest name. */
const detailCol = (entries: readonly Entry[], { label }: Columns): number => label + Math.max(...entries.map((entry) => entry.label.length)) + 2

/** The entries in view: name, legend or path, and the group where it begins. The chosen one has a frame, the marked one is filled. */
export function drawList(s: Surface, head: number, columns: Columns, row: ListRow, picker: PickerState, { state }: PanelView): void {
  const { label, end } = columns
  const entries = entriesOf(row, state.settings, state.shells, state.servers)
  const isServers = row.key === 'servers'
  const chosen = chosenEntry(row, state.settings, state.shells)
  const { first, shown, most } = listInView(state)
  const [col, right] = [detailCol(entries, columns), end - RAIL_COLS]
  s.area(0, head, s.metrics.cols, shown + 1, { kind: 'drawer', row: row.id })
  entries.slice(first, first + shown).forEach((entry, offset) => {
    const [index, line] = [first + offset, head + 1 + offset]
    const marked = index === picker.marked
    // A long name of a server leaves the day its place, and loses its beginning: the end says whose it is.
    const name = isServers ? shortenPath(entry.label, right - label - DAY_COLS) : shorten(entry.label, right - label)
    if (marked) s.slab(label - 1, line, ` ${name} `)
    else {
      s.text(label, line, name)
      if (index === chosen) s.box(label - 0.5, line, name.length + 1, 1, { width: 1.5, light: 1 })
    }
    const names = entry.group !== '' && (offset === 0 || entries[index - 1]?.group !== entry.group)
    const room = right - col - (names ? entry.group.length + 2 : 0)
    if (isServers) s.textRight(right, line, entry.detail, { dim: !marked, hot: marked })
    else s.text(col, line, row.key === 'shell' ? shortenPath(entry.detail, room) : entry.detail, { dim: !marked, hot: marked })
    if (names) s.textRight(right, line, entry.group, { dim: true })
    s.area(0, line, end, 1, { kind: 'option', index })
  })
  if (most === 0) return
  const marks = entries.flatMap(({ group }, index) => (index === 0 || group !== entries[index - 1]?.group ? [index] : []))
  drawRail(s, end - RAIL_INSET, { row: head + 1, rows: shown }, { count: entries.length, offset: first, marks })
}

interface Letter {
  readonly char: string
  /** Where it begins and ends in the text, as an input counts. */
  readonly from: number
  readonly to: number
}

function lettersOf(text: string): Letter[] {
  let at = 0
  return [...text].map((char) => {
    const from = at
    at += char.length
    return { char, from, to: at }
  })
}

/** The line on which a text is written, with its cursor. A long one moves so that the cursor stays in sight. */
function drawText(s: Surface, line: number, { label, end }: Columns, { text, from, to, at }: WritingState): void {
  const room = end - 1 - label
  // One place behind the last letter, for the cursor.
  const letters = [...lettersOf(text), { char: ' ', from: text.length, to: text.length + 1 }]
  const cursor = letters.findIndex((letter) => letter.to > to)
  const first = Math.min(Math.max(0, letters.length - room), Math.max(0, cursor - Math.floor(room * 0.75)))
  s.area(label - 1, line, room + 2, 1, { kind: 'writing' })
  letters.slice(first, first + room).forEach((letter, offset) => {
    const col = label + offset
    const cut = (offset === 0 && first > 0) || (offset === room - 1 && first + room < letters.length)
    const lit = at === 'text' && (from === to ? first + offset === cursor : letter.from >= from && letter.to <= to)
    if (lit) s.slab(col, line, cut ? '…' : letter.char)
    else s.text(col, line, cut ? '…' : letter.char, { hot: true, dim: cut })
    s.area(col, line, 1, 1, { kind: 'letter', at: letter.from })
  })
  const y = s.y(line + 0.93)
  s.strokes.line(s.x(label - 0.5), y, s.x(end - 0.5), y, { width: 1.25, light: at === 'text' ? 0.9 : 0.45 })
}

const SWITCH = 'THEN RETURN'
/** Letters of the longest label on the page of the keys, this one. */
export const KEY_LABEL_COLS = SWITCH.length

/** The two lines above the keys of the drawer: the text, and whether Return follows it. */
export function drawWriting(s: Surface, head: number, columns: Columns, writing: WritingState): void {
  drawText(s, head + 1, columns, writing)
  const look = { ...CALM, focused: writing.at === 'run' }
  const line = head + 2
  s.area(0, line, columns.end, 1, { kind: 'button', button: 'run' })
  drawLabel(s, line, columns, SWITCH, look, false)
  drawStops(s, line, columns.control, ['OFF', 'ON'], writing.run ? 1 : 0, writing.run ? 1 : 0, look, false)
}
