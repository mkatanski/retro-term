import { acceleratorOf } from '@shared/accelerator'
import { commandWith } from '@shared/commands'
import { PAGE_IDS, rowOf, type Row, type SliderRow } from '../catalog/rows'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { changesOf, sliderValue } from '../catalog/values'
import { worksWhileWriting, worksWithSettingsOpen } from '../commands'
import { focusedRow, listInView, panelLayout } from '../layout'
import { commit, received, redo, undo } from './change'
import { out, type HintId, type KeyInput, type Out, type PanelEvent, type Reduction } from './events'
import { findKey, openFind } from './find'
import { edgeRow, focusOn, jumpRows, showRow, stepKeys, stepPage, stepRow, tabRow, toPage } from './focus'
import { askingButton, askingKey, chooseAt, closePicker, keepMark, listKey, markAt, scrollList, serversChanged, writingButton, writingKey, written } from './picker'
import { isModifierKey, recorderBlur, recorderButton, recorderCap, recorderKey, recorderKeyUp } from './recorder'
import { restoreButton, restoreKey, scrollChanges } from './restore'
import { activate, clear, reset, setChoice, setSlider, toEnd, turn } from './row-keys'
import { takesShortcuts, type PanelState } from './state'
import { typedKey } from './typed'

/** Input ends a motion that is still running: what it acts on is already there. */
const still = (state: PanelState): PanelState => (state.motion === null ? state : { ...state, motion: null })

/** A drag that is over, with the value it had before or the one it reached. */
function endDrag(state: PanelState, keep: boolean, t: number): Out {
  const { drag } = state
  if (drag === null) return out(state)
  const row = rowOf(drag.row)
  if (keep || row?.kind !== 'slider') return out({ ...state, drag: null })
  const back = setSlider(state, row, drag.before, t)
  return { ...back, state: { ...back.state, drag: null } }
}

/**
 * The letter or sign a key types, for keys named by it. A layout without Latin letters types something else on every
 * key; there the place of the key counts.
 */
const signOf = ({ code, key }: KeyInput): string =>
  (/^[!-~]$/.test(key) ? key.toUpperCase() : code === 'Slash' ? '/' : /^Key([A-Z])$/.exec(code)?.[1] ?? '')
/** The place of the page that a digit opens: 1 is the first one, 0 the tenth. */
const pageAt = ({ code }: KeyInput): number | null => {
  const digit = /^Digit(\d)$/.exec(code)?.[1]
  return digit === undefined ? null : (Number(digit) + 9) % 10
}

/** Keys that mean the same on every row and on the dial. */
function rowKey(state: PanelState, key: KeyInput, t: number): Out {
  const row = focusedRow(state)
  const direction = key.code === 'ArrowRight' || key.code === 'ArrowDown' || key.code === 'PageDown' ? 1 : -1
  switch (key.code) {
    case 'ArrowUp':
    case 'ArrowDown': return out(stepRow(state, direction))
    case 'ArrowLeft':
    case 'ArrowRight':
      if (row === null) return out(state.find === null ? stepPage(state, direction, t) : state)
      if (row.kind === 'shortcut' && row.page === 'keys' && state.find === null) return out(stepKeys(state, direction))
      return turn(state, row, direction, key.shiftKey, t)
    case 'Home':
    case 'End': {
      const edge = key.code === 'Home' ? 'first' : 'last'
      return (row === null ? null : toEnd(state, row, edge, t)) ?? out(edgeRow(state, edge))
    }
    case 'PageUp':
    case 'PageDown': return out(jumpRows(state, direction * Math.max(1, panelLayout(state).room - 1)))
    case 'Enter':
    case 'NumpadEnter':
      if (key.repeat) return out(state)
      return row === null ? out(stepRow(state, 1)) : activate(state, row, t)
    default: return out(state)
  }
}

/** Keys that only act where nothing is being typed. */
function plainKey(state: PanelState, key: KeyInput, t: number): Out {
  const row = focusedRow(state)
  const page = pageAt(key)
  if (page !== null && !key.shiftKey) return out(toPage(state, PAGE_IDS[page] ?? state.page, t))
  switch (signOf(key)) {
    case 'R': return row === null || key.repeat ? out(state) : reset(state, row, t)
    case 'U': return key.shiftKey ? redo(state, t) : undo(state, t)
    case '/': return out(openFind(state))
  }
  switch (key.code) {
    case 'Tab': return out(tabRow(state, key.shiftKey ? -1 : 1))
    case 'Space': return key.repeat || row === null || row.kind === 'slider' ? out(state) : activate(state, row, t)
    case 'Backspace':
    case 'Delete': return row === null || key.repeat ? out(state) : clear(state, row, t)
    // An Esc still held from closing something else is not meant for the screen.
    case 'Escape': return key.repeat ? out(state) : out(state, { type: 'close' })
    default: return rowKey(state, key, t)
  }
}

function keyDown(state: PanelState, key: KeyInput, t: number): Reduction {
  const swallow = (result: Out): Reduction => ({ ...result, prevent: true })
  if (state.recorder !== null) return swallow(recorderKey(state, state.recorder, key, t))
  if (isModifierKey(key)) return { ...out(state), prevent: false }
  const held = key.metaKey || key.ctrlKey || key.altKey
  if (state.drag !== null && key.code === 'Escape' && !held) return swallow(endDrag(state, false, t))

  const pressed = acceleratorOf(key)
  const owner = pressed === null ? null : commandWith(pressed, state.settings.shortcuts)
  if (state.picker?.writing != null) {
    const { picker, picker: { writing } } = state
    const own = writingKey(state, picker, writing, key, signOf(key), t)
    // The input takes the others, and the app those of its commands that leave the text alone.
    return own !== null ? swallow(own) : { ...out(state), prevent: owner !== null && !worksWhileWriting(owner) }
  }
  if (state.find !== null && takesShortcuts(state)) {
    // The menu hears nothing meanwhile, so the screen has to see to its own shortcut.
    if (owner === 'settings') return swallow(out(state, { type: 'close' }))
    if (state.typed === null && state.restore === null) return swallow(findKey(state, state.find, key, t) ?? rowKey(state, key, t))
  }

  if (key.metaKey && !key.ctrlKey && !key.altKey && signOf(key) === 'Z') {
    if (state.restore !== null || state.picker !== null) return swallow(out(state))
    return swallow(key.shiftKey ? redo(state, t) : undo(state, t))
  }
  // The app carries these out, and closes the screen first where the command needs the terminal.
  if (owner !== null) return { ...out(state), prevent: !worksWithSettingsOpen(owner) }
  // Not a command of this app: Cmd+Q and the like belong to macOS.
  if (key.metaKey) return { ...out(state), prevent: false }
  if (held) return swallow(out(state))

  if (state.restore !== null) return swallow(restoreKey(state, state.restore, key, t))
  if (state.picker?.asking != null) return swallow(askingKey(state, state.picker, state.picker.asking, key, t))
  if (state.picker !== null) return swallow(listKey(state, state.picker, key, t))
  if (state.typed !== null) return swallow(typedKey(state, state.typed, key, t))
  return swallow(plainKey(state, key, t))
}

const HINT_KEYS: Readonly<Record<HintId, Pick<KeyInput, 'code' | 'key'>>> = {
  left: { code: 'ArrowLeft', key: 'ArrowLeft' },
  right: { code: 'ArrowRight', key: 'ArrowRight' },
  return: { code: 'Enter', key: 'Enter' },
  delete: { code: 'Backspace', key: 'Backspace' },
  reset: { code: 'KeyR', key: 'r' },
  undo: { code: 'KeyU', key: 'u' },
  find: { code: 'Slash', key: '/' },
  tab: { code: 'Tab', key: 'Tab' },
  esc: { code: 'Escape', key: 'Escape' },
}
const NO_MODIFIERS = { metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, repeat: false }

/** A hint does what its key does. */
const hint = (state: PanelState, id: HintId, t: number): Out => keyDown(state, { ...HINT_KEYS[id], ...NO_MODIFIERS }, t)

/** True while a question is open that everything else has to wait for. */
const asked = (state: PanelState): boolean => state.recorder !== null || state.restore !== null || state.picker?.writing != null

/** What closes an open list when it happens beside it, as everywhere. */
const BESIDE: ReadonlySet<PanelEvent['type']> = new Set<PanelEvent['type']>(['focus', 'page', 'pick', 'flip', 'grab', 'type', 'activate', 'answer'])

/** What means nothing while a question stands in the place of the list. */
const OF_LIST: ReadonlySet<PanelEvent['type']> = new Set<PanelEvent['type']>(['mark', 'choose', 'wheel', 'scroll-to', 'activate'])

/** The needle catches the factory dot. */
const caught = (row: SliderRow, value: number): number => {
  const factory = sliderValue(row, DEFAULT_SETTINGS)
  return Math.abs(value - factory) <= 1 ? factory : value
}

/**
 * Focuses a row that was clicked. It is in view, so the view stays: the second half of a double click must meet the
 * same row, and a needle must not jump away from the pointer.
 */
function pointAt(state: PanelState, id: string): PanelState {
  const { lines, room, offset } = panelLayout(state)
  return { ...focusOn(state, id), scroll: lines.length > room ? offset : null }
}

/** A row that can be reached with the pointer right now. */
const rowIn = (state: PanelState, id: string): Row | null => (asked(state) ? null : rowOf(id) ?? null)

function pointer(state: PanelState, event: PanelEvent): Out {
  const { t } = event
  const { picker } = state
  if (picker !== null && picker.asking !== null && OF_LIST.has(event.type)) return out(state)
  if (picker !== null) {
    switch (event.type) {
      case 'mark': return out(markAt(state, picker, event.index))
      case 'choose': return chooseAt(state, picker, event.index, t)
      case 'wheel': return out(scrollList(state, picker, listInView(state).first + event.lines))
      case 'scroll-to': return out(scrollList(state, picker, event.line))
      case 'button':
        if (picker.asking !== null) return askingButton(state, picker, picker.asking, event.button, t)
        return picker.writing === null ? out(state) : writingButton(state, picker, picker.writing, event.button, t)
      case 'write':
      case 'caret':
      case 'paste': return out(written(state, event))
      case 'activate': if (event.row === picker.row) return out(state)
    }
    if (picker.writing === null && BESIDE.has(event.type)) return pointer(closePicker(state), event)
  }
  switch (event.type) {
    case 'focus': return asked(state) ? out(state) : out(event.row === null ? focusOn(state, null) : pointAt(state, event.row))
    case 'page': return asked(state) || state.find !== null ? out(state) : out(toPage({ ...state, typed: null }, event.page, t, true))
    case 'pick': {
      const row = rowIn(state, event.row)
      return row?.kind === 'choice' ? setChoice(pointAt(state, row.id), row, event.index, t) : out(state)
    }
    case 'flip': {
      const row = rowIn(state, event.row)
      return row?.kind === 'switch' ? commit(pointAt(state, row.id), { [row.key]: !state.settings[row.key] }, row.id, t) : out(state)
    }
    case 'grab': {
      const row = rowIn(state, event.row)
      if (row?.kind !== 'slider') return out(state)
      const taken = { ...pointAt(state, row.id), drag: { row: row.id, before: sliderValue(row, state.settings), id: t } }
      return event.value === null ? out(taken) : setSlider(taken, row, caught(row, event.value), t)
    }
    case 'drag': {
      const row = state.drag === null ? undefined : rowOf(state.drag.row)
      return row?.kind === 'slider' ? setSlider(state, row, caught(row, event.value), t) : out(state)
    }
    case 'drop': return endDrag(state, true, t)
    case 'activate': {
      const row = rowIn(state, event.row)
      return row === null ? out(state) : activate(pointAt(state, row.id), row, t)
    }
    case 'type': {
      const row = rowIn(state, event.row)
      return row?.kind === 'slider' ? out({ ...pointAt(state, row.id), typed: { row: row.id, text: '' } }) : out(state)
    }
    case 'button':
      if (state.recorder !== null) return recorderButton(state, state.recorder, event.button, t)
      return state.restore !== null ? restoreButton(state, state.restore, event.button, t) : out(state)
    case 'cap': return state.recorder === null ? out(state) : recorderCap(state, state.recorder, event.key, t)
    case 'hint': return hint(state, event.hint, t)
    case 'wheel': {
      if (state.restore !== null) return out(scrollChanges(state, event.lines))
      const { offset, lines, room } = panelLayout(state)
      const most = Math.max(0, lines.length - room)
      return most === 0 ? out(state) : out({ ...state, scroll: Math.min(most, Math.max(0, offset + event.lines)) })
    }
    case 'scroll-to': return out({ ...state, scroll: Math.max(0, event.line) })
    case 'answer': return out(state, { type: 'close' }, { type: 'run', action: 'answer-call' })
    default: return out(state)
  }
}

/** The whole behaviour of the settings screen: what an event makes of a state, and what has to happen outside. */
export function reduce(state: PanelState, event: PanelEvent): Reduction {
  const { t } = event
  const quiet = (next: PanelState): Reduction => ({ state: next, effects: [], prevent: false })
  switch (event.type) {
    case 'open':
      return quiet({
        ...state, open: true, settings: event.settings, undo: [], redo: [], message: null, hover: null, hoverKey: null, scroll: null,
        motion: { kind: 'open', at: t, from: state.page },
      })
    case 'close':
      return quiet({
        ...state, open: false, drag: null, typed: null, recorder: null, restore: null, picker: null, find: null, hover: null, hoverKey: null, scroll: null,
        message: null, motion: null,
      })
    // A resize ends a drag and keeps its value; the focus is a name and cannot be lost.
    case 'resize': return quiet({ ...state, size: { cols: event.cols, rows: event.rows }, drag: null, scroll: null, picker: state.picker === null ? null : { ...state.picker, scroll: null } })
    case 'settings': {
      const next = received(state, event.settings, t)
      // When a knob takes the last difference away, there is nothing left to ask about.
      return quiet(next.restore !== null && changesOf(next.settings, next.servers).length === 0 ? { ...next, restore: null } : next)
    }
    case 'go-to': return quiet(asked(state) ? state : showRow({ ...state, picker: null }, event.row, t))
    case 'drop-down': return quiet({ ...state, dropDown: event.state })
    case 'shells': return quiet(keepMark(state, { ...state, shells: event.shells }))
    case 'servers': {
      const next = serversChanged(state, { ...state, servers: event.servers })
      return quiet(next.restore !== null && changesOf(next.settings, next.servers).length === 0 ? { ...next, restore: null } : next)
    }
    case 'hover': {
      const row = asked(state) || state.picker !== null ? null : event.row
      return quiet(state.hover === row && state.hoverKey === event.key ? state : { ...state, hover: row, hoverKey: event.key })
    }
    case 'keyup': return quiet(state.recorder === null ? state : recorderKeyUp(state, state.recorder, event.key))
    case 'blur': {
      const dropped = endDrag(state, true, t).state
      return quiet(dropped.recorder === null ? dropped : recorderBlur(dropped, dropped.recorder))
    }
    case 'key': return keyDown(still(state), event.key, t)
    default: return { ...pointer(still(state), event), prevent: true }
  }
}
