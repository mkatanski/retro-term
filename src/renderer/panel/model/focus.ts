import { commandGroup, PAGE_IDS, rowOf, type PageId } from '../catalog/rows'
import { focusedRow, overviewColumns, reachableRows, showsOverview } from '../layout'
import type { PanelState } from './state'

/** Moving on ends whatever was only meant for the row one leaves. */
const settled = (state: PanelState): PanelState => ({ ...state, scroll: null, typed: null, hover: null })

/** Focuses a row among those in reach, or the dial with null. */
export function focusOn(state: PanelState, id: string | null): PanelState {
  if (state.find !== null) return settled({ ...state, find: { ...state.find, focus: id ?? state.find.focus } })
  if (id === null) return settled({ ...state, focus: { kind: 'dial' } })
  return settled({ ...state, focus: { kind: 'row', id }, remembered: { ...state.remembered, [state.page]: id } })
}

export function toPage(state: PanelState, page: PageId, t: number, keepDial = state.focus.kind === 'dial'): PanelState {
  if (page === state.page) return state
  const next: PanelState = { ...settled(state), page, motion: { kind: 'page', at: t, from: state.page } }
  if (keepDial) return { ...next, focus: { kind: 'dial' } }
  const id = state.remembered[page] ?? reachableRows({ ...next, find: null })[0]
  return id === undefined ? { ...next, focus: { kind: 'dial' } } : { ...next, focus: { kind: 'row', id } }
}

/** Goes to a row wherever it is: its page opens, and find closes. */
export function showRow(state: PanelState, id: string, t: number): PanelState {
  const row = rowOf(id)
  if (row === undefined) return state
  const there = toPage({ ...state, find: null }, row.page, t, false)
  return focusOn(there, id)
}

export const stepPage = (state: PanelState, direction: 1 | -1, t: number): PanelState => {
  const page = PAGE_IDS[PAGE_IDS.indexOf(state.page) + direction]
  return page === undefined ? state : toPage(state, page, t)
}

/** Up and Down: no wrapping; above the first row is the dial. */
export function stepRow(state: PanelState, direction: 1 | -1): PanelState {
  const ids = reachableRows(state)
  const at = focusedRow(state)
  if (at === null) return direction === 1 && ids[0] !== undefined ? focusOn(state, ids[0]) : state
  const next = ids[ids.indexOf(at.id) + direction]
  if (next !== undefined) return focusOn(state, next)
  return direction === -1 && state.find === null ? focusOn(state, null) : state
}

/** Tab: dial, rows, dial. */
export function tabRow(state: PanelState, direction: 1 | -1): PanelState {
  const ring: (string | null)[] = [null, ...reachableRows(state)]
  const at = ring.indexOf(focusedRow(state)?.id ?? null)
  return focusOn(state, ring[(at + direction + ring.length) % ring.length] ?? null)
}

export function edgeRow(state: PanelState, edge: 'first' | 'last'): PanelState {
  const ids = reachableRows(state)
  const id = edge === 'first' ? ids[0] : ids.at(-1)
  return id === undefined ? state : focusOn(state, id)
}

export function jumpRows(state: PanelState, by: number): PanelState {
  const ids = reachableRows(state)
  const at = focusedRow(state)
  if (ids.length === 0) return state
  const index = Math.min(ids.length - 1, Math.max(0, (at === null ? -1 : ids.indexOf(at.id)) + by))
  return focusOn(state, ids[index] ?? null)
}

/** Left and Right on KEYS: the neighbouring column of the overview, or the neighbouring group of the list. */
export function stepKeys(state: PanelState, direction: 1 | -1): PanelState {
  const at = focusedRow(state)
  if (at === null) return state
  const columns = showsOverview(state) ? overviewColumns() : null
  if (columns === null) {
    const ids = reachableRows(state)
    const groups = [...new Set(ids.map(commandGroup))]
    const wanted = groups[groups.indexOf(commandGroup(at.id)) + direction]
    const target = wanted === undefined ? undefined : ids.find((id) => commandGroup(id) === wanted)
    return target === undefined ? state : focusOn(state, target)
  }
  const column = columns.findIndex((ids) => ids.includes(at.id))
  const target = columns[column + direction]
  if (target === undefined) return state
  const line = overviewLine(columns[column] ?? [], at.id)
  const nearest = [...target].sort((a, b) => Math.abs(overviewLine(target, a) - line) - Math.abs(overviewLine(target, b) - line))[0]
  return nearest === undefined ? state : focusOn(state, nearest)
}

/** The line of a command in its column of the overview: each group has a heading, and a blank line parts groups. */
export function overviewLine(column: readonly string[], id: string): number {
  let line = -1
  let group: string | null | undefined
  for (const other of column) {
    const next = commandGroup(other)
    line += next === group ? 1 : group === undefined ? 2 : 3
    group = next
    if (other === id) return line
  }
  return line
}
