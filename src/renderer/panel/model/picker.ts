import { cleanButtonText, typing } from '@shared/buttons'
import { chosenEntry, entriesOf, type Entry } from '../catalog/lists'
import { rowOf, type ListRow } from '../catalog/rows'
import { actionOf, withAction } from '../catalog/values'
import { listInView } from '../layout'
import { commit, say } from './change'
import { out, type ButtonId, type KeyInput, type Out } from './events'
import { tabRow } from './focus'
import { RESTORE_GUARD_SECONDS, SAME_WORD_SECONDS, type AskingState, type PanelState, type PickerState, type WritingState } from './state'

const SERVERS_ROW = 'trusted-servers'
const NONE: PickerState = { row: '', marked: 0, scroll: null, sought: null, writing: null, asking: null }

export const closePicker = (state: PanelState): PanelState => ({ ...state, picker: null })
const withPicker = (state: PanelState, picker: PickerState): Out => out({ ...state, picker })
const withWriting = (state: PanelState, picker: PickerState, writing: WritingState): Out => withPicker(state, { ...picker, writing })

/** Whoever has chosen one server means it. All at once are kept unless somebody goes to the other button, as with a restore. */
const askAbout = (server: AskingState['server'], t: number): AskingState => ({ server, openedAt: t, choice: server === 'all' ? 'keep' : 'remove' })

/** Opens the list of a row on what the row is set to now. */
export const openPicker = (state: PanelState, row: ListRow): PanelState => ({
  ...state, typed: null, hover: null, hoverKey: null, message: null,
  picker: { ...NONE, row: row.id, marked: Math.max(0, chosenEntry(row, state.settings, state.shells)) },
})

function listOf(state: PanelState, picker: PickerState): { readonly row: ListRow; readonly entries: readonly Entry[] } | null {
  const row = rowOf(picker.row)
  return row?.kind === 'list' ? { row, entries: entriesOf(row, state.settings, state.shells, state.servers) } : null
}

/** The list may have changed under the mark, which stays on what it was on, or else goes to what is chosen. */
export function keepMark(before: PanelState, state: PanelState): PanelState {
  const { picker } = state
  const list = picker === null ? null : listOf(state, picker)
  if (picker === null || list === null) return state
  const was = listOf(before, picker)?.entries[picker.marked]
  const same = list.entries.findIndex(({ value }) => JSON.stringify(value) === JSON.stringify(was?.value))
  // The last entry means all servers. Nobody gets there without having gone there.
  const elsewhere = list.row.key === 'servers' ? Math.min(picker.marked, list.entries.length - 2) : chosenEntry(list.row, state.settings, state.shells)
  const marked = same === -1 ? Math.max(0, elsewhere) : same
  return marked === picker.marked ? state : { ...state, picker: { ...picker, marked, scroll: null } }
}

/** Main has told which servers are trusted now. What the open list, or its question, was about may be gone. */
export function serversChanged(before: PanelState, state: PanelState): PanelState {
  const { picker, servers } = state
  if (picker === null || rowOf(picker.row)?.kind !== 'list' || picker.row !== SERVERS_ROW) return state
  if (servers.length === 0) return closePicker(state)
  const { asking } = picker
  const isAskedInVain = asking !== null && asking.server !== 'all' && !servers.some(({ id }) => id === asking.server)
  return keepMark(before, isAskedInVain ? { ...state, picker: { ...picker, asking: null } } : state)
}

function mark(state: PanelState, picker: PickerState, index: number, sought: PickerState['sought'] = null): Out {
  const last = (listOf(state, picker)?.entries.length ?? 1) - 1
  return withPicker(state, { ...picker, marked: Math.min(last, Math.max(0, index)), scroll: null, sought })
}

/** The first entry of the group before or after the one with the mark; a list without groups has none. */
function groupStart(entries: readonly Entry[], marked: number, direction: 1 | -1): number {
  const groups = [...new Set(entries.map(({ group }) => group))].filter((group) => group !== '')
  // What stands above all groups counts as the place before the first.
  const wanted = groups[groups.indexOf(entries[marked]?.group ?? '') + direction]
  return wanted === undefined ? marked : entries.findIndex(({ group }) => group === wanted)
}

/** The next entry that begins with these letters, or else has a word that does. The same letter again and again goes from one to the next. */
function seek(entries: readonly Entry[], marked: number, text: string): number {
  const repeated = text.length > 1 && [...text].every((letter) => letter === text[0])
  const wanted = (repeated ? text.slice(0, 1) : text).toUpperCase()
  const from = text.length === 1 || repeated ? marked + 1 : marked
  const order = entries.map((_, index) => (from + index) % entries.length)
  const label = (index: number): string => entries[index]?.label.toUpperCase() ?? ''
  return order.find((index) => label(index).startsWith(wanted)) ?? order.find((index) => label(index).includes(` ${wanted}`)) ?? marked
}

function take(state: PanelState, picker: PickerState, index: number, t: number): Out {
  const list = listOf(state, picker)
  const value = list?.entries[index]?.value
  if (list === null || value === undefined) return out(state)
  const { row } = list
  switch (value.kind) {
    case 'forget': return withPicker(state, { ...picker, marked: index, scroll: null, sought: null, asking: askAbout(value.server, t) })
    case 'shell': return commit(closePicker(state), { shell: value.path }, row.id, t)
    case 'action': return row.key === 'buttons' ? commit(closePicker(state), withAction(state.settings, row, value.action), row.id, t) : out(state)
    case 'text': {
      const action = row.key === 'buttons' ? actionOf(row, state.settings) : null
      const { text, run } = action !== null && 'text' in action ? action : { text: '', run: true }
      return withWriting(state, { ...picker, marked: index, sought: null }, { text, from: text.length, to: text.length, run, at: 'text' })
    }
  }
}

/** Keys of the open list. All others mean nothing while it is open. */
export function listKey(state: PanelState, picker: PickerState, key: KeyInput, t: number): Out {
  const entries = listOf(state, picker)?.entries ?? []
  const { marked, sought } = picker
  const started = sought !== null && t - sought.at < SAME_WORD_SECONDS ? sought.text : ''
  switch (key.code) {
    case 'ArrowUp': return mark(state, picker, marked - 1)
    case 'ArrowDown': return mark(state, picker, marked + 1)
    case 'ArrowLeft': return mark(state, picker, groupStart(entries, marked, -1))
    case 'ArrowRight': return mark(state, picker, groupStart(entries, marked, 1))
    case 'PageUp': return mark(state, picker, marked - Math.max(1, listInView(state).shown - 1))
    case 'PageDown': return mark(state, picker, marked + Math.max(1, listInView(state).shown - 1))
    case 'Home': return mark(state, picker, 0)
    case 'End': return mark(state, picker, entries.length - 1)
    case 'Enter':
    case 'NumpadEnter': return key.repeat ? out(state) : take(state, picker, marked, t)
    case 'Escape': return key.repeat ? out(state) : out(closePicker(state))
    case 'Tab': return out(tabRow(closePicker(state), key.shiftKey ? -1 : 1))
    case 'Backspace':
    case 'Delete': return key.repeat || picker.row !== SERVERS_ROW ? out(state) : take(state, picker, marked, t)
    case 'Space':
      // Between two words that are being typed it is a letter.
      if (started === '') return key.repeat ? out(state) : take(state, picker, marked, t)
  }
  if ([...key.key].length !== 1) return out(state)
  const text = started + key.key
  return mark(state, picker, seek(entries, marked, text), { text, at: t })
}

/** R on the row: all of them at once, as the factory has none. */
export const askAboutAll = (state: PanelState, row: ListRow, t: number): PanelState => {
  const opened = openPicker(state, row)
  return opened.picker === null ? state : { ...opened, picker: { ...opened.picker, marked: state.servers.length, asking: askAbout('all', t) } }
}

function answerAsking(state: PanelState, picker: PickerState, { server, openedAt }: AskingState, choice: AskingState['choice'], t: number): Out {
  // The second half of a double click on the entry, or a key that is still held, was not meant for the question.
  if (t - openedAt < RESTORE_GUARD_SECONDS) return out(state)
  if (choice === 'keep') return withPicker(state, { ...picker, asking: null })
  const name = state.servers.find(({ id }) => id === server)?.name
  // With more of them left somebody may want to go on.
  const next = server === 'all' || state.servers.length <= 1 ? closePicker(state) : { ...state, picker: { ...picker, asking: null } }
  return out(say(next, server === 'all' ? 'All of them have to ask again.' : `${name ?? 'It'} has to ask again.`, t), { type: 'forget', server })
}

export function askingKey(state: PanelState, picker: PickerState, asking: AskingState, key: KeyInput, t: number): Out {
  switch (key.code) {
    case 'ArrowLeft':
    case 'ArrowRight':
    case 'Tab': return withPicker(state, { ...picker, asking: { ...asking, choice: asking.choice === 'keep' ? 'remove' : 'keep' } })
    case 'Enter':
    case 'NumpadEnter':
    case 'Space': return key.repeat ? out(state) : answerAsking(state, picker, asking, asking.choice, t)
    case 'Escape': return key.repeat ? out(state) : withPicker(state, { ...picker, asking: null })
    default: return out(state)
  }
}

export const askingButton = (state: PanelState, picker: PickerState, asking: AskingState, button: ButtonId, t: number): Out =>
  (button === 'keep' || button === 'remove' ? answerAsking(state, picker, asking, button, t) : out(state))

function save(state: PanelState, picker: PickerState, { text, run }: WritingState, t: number): Out {
  const row = listOf(state, picker)?.row
  if (row?.key !== 'buttons') return out(closePicker(state))
  return commit(closePicker(state), withAction(state.settings, row, typing(text, run)), row.id, t)
}

/** Puts a text in the place of what is marked. */
function insert(writing: WritingState, text: string): WritingState {
  const before = writing.text.slice(0, writing.from) + cleanButtonText(text)
  const whole = cleanButtonText(before + writing.text.slice(writing.to))
  const at = Math.min(before.length, whole.length)
  return { ...writing, text: whole, from: at, to: at }
}

/** What the clipboard has to do with a text everybody expects from these keys. The menu means the terminal with them. */
function clipboardKey(state: PanelState, picker: PickerState, writing: WritingState, letter: string): Out | null {
  const { text, from, to } = writing
  switch (letter) {
    case 'A': return withWriting(state, picker, { ...writing, from: 0, to: text.length })
    case 'C': return from === to ? out(state) : out(state, { type: 'copy-text', text: text.slice(from, to) })
    case 'X': return from === to ? out(state) : { ...withWriting(state, picker, insert(writing, '')), effects: [{ type: 'copy-text', text: text.slice(from, to) }] }
    case 'V': return out(state, { type: 'paste' })
    // The input has an undo of its own that only the menu could reach; the screen's would change something else.
    case 'Z': return out(state)
    default: return null
  }
}

/**
 * Keys while the text of a key is written. Null leaves the key to the input, where the text really is: letters, dead
 * keys, an input method, and everything that moves the cursor.
 */
export function writingKey(state: PanelState, picker: PickerState, writing: WritingState, key: KeyInput, letter: string, t: number): Out | null {
  const other = writing.at === 'text' ? 'run' : 'text'
  if (key.metaKey || key.ctrlKey) return key.metaKey && !key.ctrlKey && !key.altKey && !key.shiftKey && writing.at === 'text' ? clipboardKey(state, picker, writing, letter) : null
  switch (key.code) {
    case 'Enter':
    case 'NumpadEnter': return key.repeat ? out(state) : save(state, picker, writing, t)
    case 'Escape': return key.repeat ? out(state) : withPicker(state, { ...picker, writing: null })
    case 'Tab': return withWriting(state, picker, { ...writing, at: other })
    // There is one line of text, so these two have nowhere else to go.
    case 'ArrowUp':
    case 'ArrowDown': return withWriting(state, picker, { ...writing, at: key.code === 'ArrowDown' ? 'run' : 'text' })
  }
  if (writing.at === 'text') return null
  switch (key.code) {
    case 'ArrowLeft':
    case 'ArrowRight': return withWriting(state, picker, { ...writing, run: key.code === 'ArrowRight' })
    case 'Space': return key.repeat ? out(state) : withWriting(state, picker, { ...writing, run: !writing.run })
    default: return out(state)
  }
}

export function writingButton(state: PanelState, picker: PickerState, writing: WritingState, button: ButtonId, t: number): Out {
  switch (button) {
    case 'set': return save(state, picker, writing, t)
    case 'cancel': return withPicker(state, { ...picker, writing: null })
    case 'run': return withWriting(state, picker, { ...writing, run: !writing.run })
    default: return out(state)
  }
}

/** The input says what it holds, was clicked in, or gets what was on the clipboard. */
export function written(state: PanelState, event: { readonly type: 'write'; readonly text: string; readonly from: number; readonly to: number } | { readonly type: 'caret'; readonly at: number } | { readonly type: 'paste'; readonly text: string }): PanelState {
  const { picker } = state
  if (picker?.writing == null) return state
  const { writing } = picker
  const to = (next: WritingState): PanelState => ({ ...state, picker: { ...picker, writing: next } })
  switch (event.type) {
    case 'write': {
      const { text, from, to: end } = event
      return text === writing.text && from === writing.from && end === writing.to ? state : to({ ...writing, text, from, to: end })
    }
    case 'caret': {
      const at = Math.min(writing.text.length, Math.max(0, event.at))
      return to({ ...writing, from: at, to: at, at: 'text' })
    }
    case 'paste': return to(insert(writing, event.text))
  }
}

/** What the pointer does with the open list. */
export function markAt(state: PanelState, picker: PickerState, index: number): PanelState {
  const { first } = listInView(state)
  return picker.writing !== null || picker.marked === index ? state : { ...state, picker: { ...picker, marked: index, scroll: first, sought: null } }
}
export const chooseAt = (state: PanelState, picker: PickerState, index: number, t: number): Out => (picker.writing === null ? take(state, picker, index, t) : out(state))

export function scrollList(state: PanelState, picker: PickerState, to: number): PanelState {
  const { most } = listInView(state)
  return { ...state, picker: { ...picker, scroll: Math.min(most, Math.max(0, to)) } }
}
