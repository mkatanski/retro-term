import { actionOf, changesOf, factoryText, isChanged, shortcutOf } from '../catalog/values'
import type { Row } from '../catalog/rows'
import { focusedRow, showsOverview } from '../layout'
import type { HintId } from './events'
import type { PanelState, PickerState, WritingState } from './state'

export interface Hint {
  /** What a click does; null for a hint that only tells. */
  readonly id: HintId | null
  /** `< >` stands for the two arrow keys, which are two buttons. */
  readonly key: string
  readonly does: string
}

export const ARROWS = '< >'

const RETURN_DOES: Readonly<Record<Row['kind'], string>> = {
  slider: 'type', choice: 'next', switch: 'switch', action: 'do it', shortcut: 'record', info: 'copy', list: 'choose',
}

const hint = (id: HintId | null, key: string, does: string): Hint => ({ id, key, does })

/** What Left and Right do on a row, or null. */
function arrowsOn(row: Row, state: PanelState): string | null {
  if (row.kind === 'slider' || row.kind === 'choice' || row.kind === 'switch') return 'turn'
  if (row.kind === 'shortcut' && row.page === 'keys' && state.find === null) return showsOverview(state) ? 'column' : 'group'
  return null
}

function returnOn(row: Row, state: PanelState): string | null {
  if (row.kind === 'action' && row.action === 'restore' && changesOf(state.settings, state.servers).length === 0) return null
  if (row.kind === 'info' && row.page !== 'service') return null
  if (row.kind === 'list' && row.key === 'servers') return state.servers.length === 0 ? null : 'show them'
  return RETURN_DOES[row.kind]
}

const listHints = ({ row }: PickerState): Hint[] => [
  ...(row === 'shell' || row === 'trusted-servers' ? [] : [hint('left', ARROWS, 'group')]), hint('return', 'RETURN', row === 'trusted-servers' ? 'take off' : 'take it'), hint(null, 'A-Z', 'go to'), hint('esc', 'ESC', 'leave it'),
]

/** Return and Esc stand in the drawer, beside what they are about. */
const writingHints = ({ at }: WritingState): Hint[] =>
  (at === 'text' ? [hint('tab', 'TAB', 'to the switch')] : [hint('left', ARROWS, 'turn'), hint('tab', 'TAB', 'to the text')])

/** Whether Delete takes something away from the row. */
function clears(row: Row, { settings }: PanelState): string | null {
  if (row.kind === 'shortcut' && shortcutOf(row.command, settings) !== null) return 'no shortcut'
  return row.kind === 'list' && row.key === 'buttons' && actionOf(row, settings) !== null ? 'nothing' : null
}

/** The keys that work now, from left to right. The last one always stays; the others go from the right when short of room. */
export function hintsOf(state: PanelState): Hint[] {
  if (state.recorder?.mode === 'taken') {
    return [hint('left', ARROWS, 'choose'), hint('return', 'RETURN', 'do it'), hint(null, 'ANY SHORTCUT', 'try another'), hint('esc', 'ESC', 'leave it')]
  }
  if (state.recorder !== null) return [hint(null, 'ANY SHORTCUT', state.recorder.mode === 'refused' ? 'try another' : 'record it')]
  if (state.restore !== null) return [hint('left', ARROWS, 'choose'), hint('return', 'RETURN', 'do it'), hint('esc', 'ESC', 'keep mine')]
  if (state.picker?.asking != null) return [hint('left', ARROWS, 'choose'), hint('return', 'RETURN', 'do it'), hint('esc', 'ESC', 'keep it')]
  if (state.picker !== null) return state.picker.writing === null ? listHints(state.picker) : writingHints(state.picker.writing)
  if (state.typed !== null) return [hint(null, '0-9', 'type'), hint('return', 'RETURN', 'set'), hint('esc', 'ESC', 'cancel')]
  const row = focusedRow(state)
  const hints: Hint[] = []
  if (row === null && state.find === null) hints.push(hint('left', ARROWS, 'page'))
  if (row !== null) {
    const arrows = arrowsOn(row, state)
    const does = returnOn(row, state)
    if (arrows !== null) hints.push(hint('left', ARROWS, arrows))
    if (does !== null) hints.push(hint('return', 'RETURN', does))
    const cleared = state.find === null ? clears(row, state) : null
    if (cleared !== null) hints.push(hint('delete', 'DELETE', cleared))
    if (isChanged(row, state.settings, state.servers) && state.find === null) hints.push(hint('reset', 'R', `back to ${factoryText(row)}`))
  }
  // Every letter goes to the find line, so no key that is a letter is offered there.
  if (state.find !== null) return [...hints, ...(row === null ? [] : [hint('tab', 'TAB', 'its page')]), hint('esc', 'ESC', 'back')]
  if (state.undo.length > 0) hints.push(hint('undo', 'U', 'undo'))
  return [...hints, hint('find', '/', 'find'), hint('esc', 'ESC', 'close')]
}

/** Columns a hint takes, with the blanks that part it from the next. */
export const HINT_GAP = 3
export const hintWidth = ({ key, does }: Hint): number => key.length + 1 + does.length

/**
 * The hints that fit into `cols`: they go one by one, those next to `/ find` first, then it; the last one never.
 */
export function fitHints(hints: readonly Hint[], cols: number): Hint[] {
  const shown = [...hints]
  const width = (): number => shown.reduce((sum, item) => sum + hintWidth(item) + HINT_GAP, -HINT_GAP)
  while (shown.length > 1 && width() > cols) {
    const find = shown.findIndex((item) => item.id === 'find')
    shown.splice(find > 0 ? find - 1 : Math.max(0, shown.length - 2), 1)
  }
  return shown
}

/** The name of a hint's button: its words. */
export const hintName = ({ does }: Hint, side?: 'left' | 'right'): string =>
  `${does.charAt(0).toUpperCase()}${does.slice(1)}${side === undefined ? '' : ` ${side}`}`
