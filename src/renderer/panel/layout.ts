import { COMMAND_GROUPS, COMMAND_IDS, COMMANDS, type CommandGroup } from '@shared/commands'
import { entriesOf } from './catalog/lists'
import { searchRows, ownerRow } from './catalog/search'
import { keyRowId, PAGE_LABELS, rowOf, ROWS, rowsOfPage, type PageId, type Row } from './catalog/rows'
import { changesOf } from './catalog/values'
import type { PanelState } from './model/state'
import { WIDE_COLS, WIDE_ROWS } from './panel-font-size'

export interface Area {
  readonly col: number
  readonly row: number
  readonly cols: number
  readonly rows: number
}

export type Line =
  | { readonly kind: 'blank' }
  | { readonly kind: 'heading'; readonly text: string; readonly group: string }
  | { readonly kind: 'row'; readonly id: string }
  /** Line `part` (from 1) of the drawer that hangs below a row. */
  | { readonly kind: 'drawer'; readonly row: string; readonly part: number }
  /** A line of the list of what a restore would change. */
  | { readonly kind: 'change'; readonly index: number }

export type FieldForm = 'full' | 'compact' | 'board'

export interface PanelLayout {
  readonly cols: number
  readonly rows: number
  readonly rule: number
  readonly help: number
  /** Row of the key hints. */
  readonly hints: number
  /** Three columns of commands instead of rows. */
  readonly overview: Area | null
  /** Columns of the rows; its width is P. */
  readonly controls: Area
  readonly field: Area | null
  /** `full` has a title and graph paper, `compact` neither, `board` is the bare keyboard below a drawer. */
  readonly fieldForm: FieldForm
  /** True when the field stands beside the controls, so that a wire can reach it. */
  readonly beside: boolean
  readonly lines: readonly Line[]
  /** First line in view, and how many are. */
  readonly offset: number
  readonly room: number
}

export const MIN_CONTROLS = 55
export const MAX_CONTROLS = 74
const GUTTER = 3
const NARROW_FIELD_COL = MIN_CONTROLS + GUTTER
/** Rows a field below the controls needs. */
const FIELD_BELOW_ROWS = 9
/** The keyboard without its extras. */
export const BOARD_ROWS = 6
export const RECORDER_LINES = 3
export const RESTORE_LINES = 2
/** The text, the switch for Return, and the keys that work. */
export const WRITING_LINES = 3
/** Entries of a list that are worth hiding the other rows for. */
const LEAST_ENTRIES = 8

/** The groups of the overview's three columns, as equal in length as they get: together they have more lines than a small tube. */
export const OVERVIEW_COLUMNS: readonly (readonly CommandGroup[])[] = [['EDIT', 'WINDOW'], ['CHANNELS', 'VIEW'], ['MONITOR']]

const commandsOf = (group: CommandGroup): string[] => COMMAND_IDS.filter((id) => COMMANDS[id].group === group).map(keyRowId)

/** KEYS shows all commands at once where there is room and nothing is being recorded. */
export const showsOverview = ({ page, find, recorder, size }: PanelState): boolean =>
  page === 'keys' && find === null && recorder === null && size.cols >= WIDE_COLS && size.rows >= WIDE_ROWS

/** The rows of the overview, column by column. */
const overviewRows = (): string[] => OVERVIEW_COLUMNS.flatMap((groups) => groups.flatMap(commandsOf))

/** The lines of the overview's columns: each group under its name, with a blank line between two where its column has room. */
export function overviewLines(room: number): Line[][] {
  return OVERVIEW_COLUMNS.map((groups) => {
    const parts = groups.map((group): Line[] => [heading(group), ...commandsOf(group).map((id): Line => ({ kind: 'row', id }))])
    const tight = parts.flat()
    return tight.length + parts.length - 1 <= room ? parts.flatMap((part, index): Line[] => (index === 0 ? part : [{ kind: 'blank' }, ...part])) : tight
  })
}

/** The line of a row in its column, or -1. */
export const lineOf = (lines: readonly Line[], id: string | null): number => lines.findIndex((line) => line.kind === 'row' && line.id === id)

/**
 * Rows that find lists right now. The focused one stays even when it no longer fits, because its value is the
 * factory's again or its shortcut another one: it must not vanish under the hand that changes it.
 */
export function findResults({ find, settings, servers }: PanelState): Row[] {
  if (find === null) return []
  const owner = find.looked === null ? null : ownerRow(find.looked, settings)
  const fits = find.looked === null ? searchRows(find.text, settings, servers) : owner === null ? [] : [owner]
  return find.focus === null || fits.some((row) => row.id === find.focus) ? fits : ROWS.filter((row) => row.id === find.focus || fits.includes(row))
}

/** The rows the focus can reach, in the order in which Down walks them. */
export function reachableRows(state: PanelState): string[] {
  if (state.find !== null) return findResults(state).map((row) => row.id)
  if (state.page !== 'keys') return rowsOfPage(state.page).map((row) => row.id)
  return showsOverview(state) ? overviewRows() : COMMAND_GROUPS.flatMap(commandsOf)
}

/** The row that has the focus, wherever it is listed. */
export function focusedRow({ find, focus }: PanelState): Row | null {
  if (find !== null) return find.focus === null ? null : rowOf(find.focus) ?? null
  return focus.kind === 'row' ? rowOf(focus.id) ?? null : null
}

/** Rows between the dial and the rule. */
const contentRows = (rows: number): number => Math.max(1, rows - 3 - topRow(rows))

/** Which entries of the open list are in view. It leaves room for the other rows of the page where it has enough itself. */
export function listInView(state: PanelState): { readonly first: number; readonly shown: number; readonly most: number } {
  const { picker, settings, shells, servers, page, find, size: { cols, rows } } = state
  const row = picker === null ? undefined : rowOf(picker.row)
  if (picker === null || row?.kind !== 'list') return { first: 0, shown: 0, most: 0 }
  const count = entriesOf(row, settings, shells, servers).length
  const room = Math.max(2, contentRows(rows) - (cols >= WIDE_COLS ? 1 : 0))
  const others = find === null ? rowsOfPage(page).length : room
  const shown = Math.min(count, Math.max(room - others, Math.min(LEAST_ENTRIES, room - 1)))
  const most = count - shown
  return { first: Math.min(most, Math.max(0, picker.scroll ?? picker.marked - Math.floor(shown / 2))), shown, most }
}

/** The row whose drawer is open, and how many lines it has. */
function drawerOf(state: PanelState): { readonly row: string; readonly lines: number } | null {
  if (state.recorder !== null) return { row: state.recorder.row, lines: RECORDER_LINES }
  if (state.restore !== null) return { row: 'restore', lines: RESTORE_LINES }
  if (state.picker?.asking != null) return { row: state.picker.row, lines: RESTORE_LINES }
  if (state.picker !== null) return { row: state.picker.row, lines: state.picker.writing === null ? listInView(state).shown : WRITING_LINES }
  return null
}

const withDrawer = (lines: readonly Line[], drawer: ReturnType<typeof drawerOf>): Line[] =>
  lines.flatMap((line): Line[] => (drawer !== null && line.kind === 'row' && line.id === drawer.row
    ? [line, ...Array.from({ length: drawer.lines }, (_, index): Line => ({ kind: 'drawer', row: drawer.row, part: index + 1 }))]
    : [line]))

const heading = (text: string): Line => ({ kind: 'heading', text, group: text })

function keyLines(): Line[] {
  return COMMAND_GROUPS.flatMap((group): Line[] => [heading(group), ...commandsOf(group).map((id): Line => ({ kind: 'row', id }))])
}

function findLines(rows: readonly Row[]): Line[] {
  const pages = [...new Set(rows.map((row) => row.page))]
  return pages.flatMap((page: PageId): Line[] => [heading(PAGE_LABELS[page]), ...rows.filter((row) => row.page === page).map((row): Line => ({ kind: 'row', id: row.id }))])
}

/**
 * The rows of a page as lines. Free rows become blank lines: first between groups, the last group first, then between
 * all rows.
 */
export function spread(rows: readonly Row[], room: number, extra = 0): Line[] {
  const groups = [...new Set(rows.map((row) => row.group))].map((group) => rows.filter((row) => row.group === group))
  const count = rows.length + extra
  const gaps = groups.length - 1
  const airy = 2 * count + gaps - 1 <= room
  let without = Math.max(0, count * (airy ? 2 : 1) + gaps - (airy ? 1 : 0) - room)
  return groups.flatMap((group, index): Line[] => {
    const lines = group.flatMap((row, place): Line[] => (airy && (index > 0 || place > 0) ? [{ kind: 'blank' }, { kind: 'row', id: row.id }] : [{ kind: 'row', id: row.id }]))
    if (index === 0) return lines
    // Where not every group can have its blank line, the first ones go without.
    if (without > 0) {
      without -= 1
      return lines
    }
    return [{ kind: 'blank' }, ...lines]
  })
}

/** First line in view of all three columns, which scroll as one. The first line names a group, so the focus is never on it. */
function overviewOffset(columns: readonly (readonly Line[])[], { focus, scroll }: PanelState, room: number): number {
  const most = Math.max(0, ...columns.map((lines) => lines.length - room))
  if (scroll !== null) return Math.min(most, Math.max(0, scroll))
  const at = focus.kind === 'row' ? Math.max(...columns.map((lines) => lineOf(lines, focus.id))) : 0
  return Math.max(0, Math.min(most, at - Math.floor(room / 2), at - 1))
}

/** First line in view: the focused part stays near the middle, and no blank lines show at either end. */
function offsetFor(first: number, last: number, lines: readonly Line[], room: number, sticky: boolean): number {
  const most = Math.max(0, lines.length - room)
  let offset = Math.min(Math.max(0, first - Math.floor((room - (last - first)) / 2)), most)
  if (last >= offset + room) offset = Math.min(most, last - room + 1)
  // A list with headings names the group in its first line, so a row cannot stand there.
  const least = sticky && lines[first]?.kind === 'row' && first > 0 ? first - 1 : first
  return settle(Math.max(0, Math.min(offset, least)), lines, sticky)
}

/** A heading that would be the second line in view becomes the first: the line above it could only repeat it. */
const settle = (offset: number, lines: readonly Line[], sticky: boolean): number =>
  sticky && offset > 0 && lines[offset]?.kind !== 'heading' && lines[offset + 1]?.kind === 'heading' ? offset + 1 : offset

const topRow = (rows: number): number => (rows >= 18 ? 3 : 2)

/**
 * Which of its changes the restore question lists: the first of them, and how many lines there are. In the field its
 * title and frame take as many rows as the row and its drawer do without one.
 */
export function changesInView({ settings, servers, scroll, size: { rows } }: PanelState): { readonly first: number; readonly shown: number; readonly most: number } {
  const count = changesOf(settings, servers).length
  const shown = Math.max(1, Math.min(count, rows - 3 - topRow(rows) - 1 - RESTORE_LINES))
  const most = Math.max(0, count - shown)
  return { first: Math.min(most, Math.max(0, scroll ?? 0)), shown, most }
}

/** Where everything stands: a function of the window's cells, the page and the state. */
export function panelLayout(state: PanelState): PanelLayout {
  const { cols, rows } = state.size
  const top = topRow(rows)
  const rule = rows - 3
  const frame = { cols, rows, rule, help: rule + 1, hints: rule + 2 }
  const content = contentRows(rows)
  const wide = cols >= WIDE_COLS
  const p = wide ? Math.min(MAX_CONTROLS, Math.max(MIN_CONTROLS, Math.floor(cols / 2))) : Math.min(cols, cols >= MAX_CONTROLS ? MIN_CONTROLS : cols)
  const noField = { field: null, fieldForm: 'full' as const, beside: false }

  if (showsOverview(state)) {
    const area = { col: 0, row: 2, cols, rows: rule - 2 }
    const columns = overviewLines(area.rows)
    // The longest column stands for all of them: it says how far they scroll.
    const lines = columns.reduce((longest, column) => (column.length > longest.length ? column : longest))
    return { ...frame, overview: area, controls: area, ...noField, lines, offset: overviewOffset(columns, state, area.rows), room: area.rows }
  }

  const drawer = drawerOf(state)
  const list = state.find !== null || state.page === 'keys'
  const pageRows = list ? [] : rowsOfPage(state.page)
  // Beside a titled field the rows start one lower, so that the first of them meets the frame and not the title.
  const besideRows = { col: 0, row: top + 1, cols: p, rows: Math.max(1, content - 1) }
  const allRows = { col: 0, row: top, cols: p, rows: content }
  const focus = drawer?.row ?? focusedRow(state)?.id ?? null

  const place = (controls: Area, lines: readonly Line[], rest: Pick<PanelLayout, 'field' | 'fieldForm' | 'beside'>): PanelLayout => {
    const room = controls.rows
    const first = lines.findIndex((line) => line.kind === 'row' && line.id === focus)
    const last = first + (drawer !== null && first >= 0 ? drawer.lines : 0)
    const follow = first < 0 ? 0 : offsetFor(first, last, lines, room, list)
    const most = Math.max(0, lines.length - room)
    const offset = state.scroll === null || drawer !== null ? follow : settle(Math.min(most, Math.max(0, state.scroll)), lines, list)
    return { ...frame, overview: null, controls, ...rest, lines, offset, room }
  }

  if (wide) {
    const field = { col: p + GUTTER, row: top, cols: cols - p - GUTTER, rows: content }
    const hasField = !list || state.page === 'keys' || state.recorder !== null || focusedRow(state) !== null || state.find?.looked != null
    const lines = list
      ? withDrawer(state.find !== null ? findLines(findResults(state)) : keyLines(), drawer)
      : withDrawer(spread(pageRows, besideRows.rows, drawer?.lines ?? 0), drawer)
    return place(besideRows, lines, hasField ? { field, fieldForm: 'full', beside: true } : noField)
  }

  // Without room beside them, the drawer of a recorder is all that is left of the rows, and the keyboard stands below it.
  if (state.recorder !== null) {
    const lines = withDrawer([{ kind: 'row', id: state.recorder.row }], drawer)
    // A blank line parts the two where there is one to spare.
    const gap = content - lines.length > BOARD_ROWS ? 1 : 0
    const below = content - lines.length - gap
    const controls = { ...allRows, rows: lines.length }
    return place(controls, lines, below >= BOARD_ROWS
      ? { field: { col: 0, row: top + lines.length + gap, cols, rows: below }, fieldForm: 'board', beside: false }
      : noField)
  }
  if (list) return place(allRows, withDrawer(state.find !== null ? findLines(findResults(state)) : keyLines(), drawer), noField)

  // The list of what a restore changes stands in the field; without one it takes the place of the facts.
  if (state.restore !== null) {
    const { first, shown } = changesInView(state)
    const lines = withDrawer([...Array.from({ length: shown }, (_, index): Line => ({ kind: 'change', index: first + index })), { kind: 'row', id: 'restore' }], drawer)
    return place(allRows, lines, noField)
  }

  const natural = pageRows.length + new Set(pageRows.map((row) => row.group)).size - 1
  const below = content - natural - 1
  if (drawer === null && cols >= MAX_CONTROLS && below >= FIELD_BELOW_ROWS) {
    const lines = spread(pageRows, natural)
    return place({ ...allRows, rows: natural }, lines, { field: { col: 0, row: top + natural + 1, cols, rows: below }, fieldForm: 'full', beside: false })
  }
  const lines = withDrawer(spread(pageRows, content, drawer?.lines), drawer)
  return place(allRows, lines, cols >= MAX_CONTROLS
    ? { field: { col: NARROW_FIELD_COL, row: top, cols: cols - NARROW_FIELD_COL, rows: content }, fieldForm: 'compact', beside: true }
    : noField)
}

/**
 * The lines in view. In a list with headings the first one always names the group of the next, and the last one is
 * never a heading: it would name nothing.
 */
export function linesInView({ lines, offset, room }: Pick<PanelLayout, 'lines' | 'offset' | 'room'>): Line[] {
  const cut = lines.slice(offset, offset + room)
  const shown = cut.length > 1 && cut.at(-1)?.kind === 'heading' ? [...cut.slice(0, -1), { kind: 'blank' } as const] : cut
  const first = shown[0]
  if (offset === 0 || first === undefined || first.kind === 'heading') return shown
  const next = lines.slice(0, offset + 1).findLast((line) => line.kind === 'heading')
  return next === undefined ? shown : [next, ...shown.slice(1)]
}
