import { commandInfo } from '@shared/commands'
import { ariaShortcut, isModifier, spokenShortcut } from '../catalog/caps'
import { PAGE_IDS, pageName, rowOf, type Row } from '../catalog/rows'
import { changesOf, choiceIndex, factText, factoryText, idleReason, isChanged, shortcutOf, sliderValue } from '../catalog/values'
import { IDLE_HELP } from '../catalog/words'
import type { Picture } from '../draw/draw'
import type { HitArea, Target } from '../draw/surface'
import type { PanelView } from '../draw/view'
import { BOARD, HIGH_KEYS } from '../figures/keyboard-keys'
import { focusedRow, reachableRows } from '../layout'
import { drawerWords } from '../model/drawer-words'
import type { Happening } from '../model/events'

export interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** One element of the hidden page: what assistive technology and tests see of something drawn. */
export interface Widget {
  /** Stable among its siblings' descendants: the element is kept while the key stays. */
  readonly key: string
  readonly tag: 'div' | 'button' | 'input'
  /** Every attribute it has; others are taken away. */
  readonly attrs: Readonly<Record<string, string>>
  readonly text?: string
  /** Where it is drawn, CSS px in the flat picture; null lies over the whole screen. */
  readonly box: Box | null
  /** It has the keyboard. */
  readonly focus?: boolean
  /** What a click on it means. */
  readonly click?: Happening
  readonly children?: readonly Widget[]
}

type Find = (matches: (target: Target) => boolean) => Box | null

const SPOKEN_KEYS: Readonly<Record<string, string>> = { Cmd: 'Command', Ctrl: 'Control', Alt: 'Option', Shift: 'Shift' }
const BUTTON_NAMES: Readonly<Record<string, string>> = {
  move: 'Move it', leave: 'Leave it', clear: 'No shortcut', cancel: 'Leave it', keep: 'Keep mine', restore: 'Restore',
}

const tabId = (page: string): string => `rt-panel-tab-${page}`
export const rowElementId = (row: string): string => `rt-panel-row-${row.replace(/[^a-z0-9]+/gi, '-')}`

const boxOf = ({ x, y, width, height }: HitArea): Box => ({ x, y, width, height })

/** What every row's element says about its state. */
function rowAttrs(row: Row, view: PanelView): Record<string, string> {
  const { settings } = view.state
  const idle = idleReason(row, settings)
  return {
    id: rowElementId(row.id),
    'data-row': row.id,
    ...(isChanged(row, settings) ? { 'data-changed': 'true' } : {}),
    ...(idle === null ? {} : { 'aria-description': IDLE_HELP[idle] }),
  }
}

function rowWidget(row: Row, view: PanelView, find: Find, focused: boolean): Widget {
  const { state, machine } = view
  const { settings } = state
  const box = find((target) => target.kind === 'row' && target.row === row.id && target.part === 'body')
  const base = { key: `row:${row.id}`, box, tabindex: focused ? '0' : '-1' }
  const attrs = { ...rowAttrs(row, view), tabindex: base.tabindex }
  const focus = focused && state.recorder === null && state.restore === null && state.find === null
  switch (row.kind) {
    case 'slider': {
      const value = sliderValue(row, settings)
      const typed = state.typed?.row === row.id ? state.typed.text : null
      return {
        key: base.key, tag: 'div', box, focus, click: { type: 'focus', row: row.id },
        attrs: {
          ...attrs, role: typed === null ? 'slider' : 'spinbutton', 'aria-label': row.name, 'aria-valuemin': '0', 'aria-valuemax': '100',
          'aria-valuenow': String(value), 'aria-valuetext': typed ?? `${value}, factory ${factoryText(row)}`,
          ...(typed === null ? { 'aria-orientation': 'horizontal' } : {}),
        },
      }
    }
    case 'choice': {
      const chosen = choiceIndex(row, settings)
      return {
        key: base.key, tag: 'div', box,
        attrs: { ...rowAttrs(row, view), role: 'radiogroup', 'aria-label': row.name },
        children: row.stopNames.map((name, index): Widget => ({
          key: `stop:${row.id}:${index}`, tag: 'div', focus: focus && index === chosen, click: { type: 'pick', row: row.id, index },
          box: find((target) => target.kind === 'stop' && target.row === row.id && target.index === index) ?? box,
          attrs: { role: 'radio', 'aria-label': name, 'aria-checked': String(index === chosen), tabindex: focused && index === chosen ? '0' : '-1' },
        })),
      }
    }
    case 'switch': return {
      key: base.key, tag: 'div', box, focus, click: { type: 'flip', row: row.id },
      attrs: { ...attrs, role: 'switch', 'aria-label': row.name, 'aria-checked': String(settings[row.key]) },
    }
    case 'action': {
      if (row.action === 'restore' && changesOf(settings).length === 0) return infoWidget(row, 'Nothing changed', attrs, box, focus)
      return { key: base.key, tag: 'button', box, focus, click: { type: 'activate', row: row.id }, attrs: { ...attrs, type: 'button', 'aria-label': row.name } }
    }
    case 'shortcut': {
      const shortcut = shortcutOf(row.command, settings)
      return {
        key: base.key, tag: 'button', box, focus, click: { type: 'activate', row: row.id },
        attrs: {
          ...attrs, type: 'button', 'aria-label': row.page === 'keys' ? commandInfo(row.command).label : row.name,
          ...(shortcut === null ? {} : { 'aria-keyshortcuts': ariaShortcut(shortcut) }),
          'aria-description': `${spokenShortcut(shortcut)}${isChanged(row, settings) ? ', changed' : ''}`,
        },
      }
    }
    case 'info': return infoWidget(row, factText(row, machine), attrs, box, focus)
  }
}

function infoWidget(row: Row, value: string, attrs: Record<string, string>, box: Box | null, focus: boolean): Widget {
  const { id = '', tabindex = '-1', ...rest } = attrs
  return {
    key: `row:${row.id}`, tag: 'div', box, attrs: { ...rest, 'data-kind': 'information' },
    children: [
      { key: `term:${row.id}`, tag: 'div', box, text: row.name, attrs: { role: 'term', id: `${id}-term` } },
      { key: `value:${row.id}`, tag: 'div', box, text: value, focus, click: { type: 'focus', row: row.id }, attrs: { role: 'definition', id, tabindex, 'aria-labelledby': `${id}-term` } },
    ],
  }
}

function tabs(view: PanelView, find: Find): Widget {
  const { state } = view
  const onDial = state.focus.kind === 'dial' && state.find === null && state.recorder === null && state.restore === null
  return {
    key: 'tabs', tag: 'div', box: null, attrs: { role: 'tablist', 'aria-label': 'Pages' },
    children: PAGE_IDS.map((page): Widget => {
      const selected = page === state.page
      return {
        key: `tab:${page}`, tag: 'div', box: find((target) => target.kind === 'tab' && target.page === page), text: pageName(page),
        focus: onDial && selected, click: { type: 'page', page },
        attrs: { role: 'tab', id: tabId(page), 'aria-selected': String(selected), 'aria-controls': 'rt-panel-rows', tabindex: selected ? '0' : '-1' },
      }
    }),
  }
}

/** The keys of the drawn keyboard, for recording without a keyboard. */
function keyboardWidget(view: PanelView, find: Find): Widget[] {
  const { recorder } = view.state
  const keys = [...new Set([...HIGH_KEYS, ...BOARD.flat()].map(([key]) => key)), 'Down']
  const shown = keys.flatMap((key): Widget[] => {
    const box = find((target) => target.kind === 'cap' && target.key === key)
    if (box === null) return []
    const modifier = isModifier(key)
    const pressed = modifier && recorder !== null && (recorder.held.includes(key) || recorder.latched.includes(key))
    return [{
      key: `cap:${key}`, tag: 'button', box, click: { type: 'cap', key },
      attrs: { type: 'button', tabindex: '-1', 'aria-label': modifier ? SPOKEN_KEYS[key] ?? key : `Key ${spokenShortcut(key)}`, ...(modifier ? { 'aria-pressed': String(pressed) } : {}) },
    }]
  })
  return shown.length === 0 ? [] : [{ key: 'keyboard', tag: 'div', box: null, attrs: { role: 'group', 'aria-label': 'Keyboard' }, children: shown }]
}

/** What a restore would change, line by line: drawn in the field, or in place of the facts. */
const changeList = ({ state }: PanelView): Widget => ({
  key: 'changes', tag: 'div', box: null, attrs: { role: 'list', 'aria-label': 'Changes' },
  children: changesOf(state.settings).map(({ row, from, to }): Widget => ({
    key: `change:${row.id}`, tag: 'div', box: null, attrs: { role: 'listitem' }, text: `${row.name}: ${from}, factory ${to}`,
  })),
})

function question(view: PanelView, find: Find): Widget[] {
  const words = drawerWords(view.state)
  if (words === null) return []
  const asks = words.buttons.some((button) => button.chosen)
  return [{
    key: 'question', tag: 'div', box: find((target) => target.kind === 'drawer'), focus: !asks,
    attrs: { role: 'alertdialog', 'aria-label': words.name, 'aria-modal': 'true', tabindex: '-1' },
    children: [
      {
        key: 'question-lines', tag: 'div', box: null, attrs: { 'aria-live': 'assertive', 'aria-atomic': 'true' },
        text: [words.prompt ?? (words.caps === null ? '' : spokenShortcut(words.caps.shortcut === '' ? null : words.caps.shortcut)), ...words.lines].filter((line) => line !== '').join(' '),
      },
      ...(view.state.restore === null ? [] : [changeList(view)]),
      ...words.buttons.map((button): Widget => ({
        key: `button:${button.id}`, tag: 'button', box: find((target) => target.kind === 'button' && target.button === button.id),
        focus: button.chosen, click: { type: 'button', button: button.id },
        attrs: { type: 'button', 'aria-label': BUTTON_NAMES[button.id] ?? button.text, tabindex: button.chosen ? '0' : '-1' },
      })),
      ...(view.state.recorder === null ? [] : keyboardWidget(view, find)),
    ],
  }]
}

function footer(view: PanelView, picture: Picture, find: Find): Widget[] {
  const hints = picture.areas.flatMap((area): Widget[] => (area.target.kind !== 'hint' ? [] : [{
    key: `hint:${area.target.hint}`, tag: 'button', box: boxOf(area), click: { type: 'hint', hint: area.target.hint },
    attrs: { type: 'button', tabindex: '-1', 'aria-label': area.target.name, 'data-hint': area.target.hint },
  }]))
  const call = find((target) => target.kind === 'call')
  const [calling] = view.machine.facts.calling
  return [
    { key: 'status', tag: 'div', box: find((target) => target.kind === 'status'), text: view.status, attrs: { role: 'status', 'aria-live': 'polite' } },
    ...hints,
    ...(call === null || calling === undefined ? [] : [{
      key: 'call', tag: 'button' as const, box: call, click: { type: 'answer' as const }, attrs: { type: 'button', tabindex: '-1', 'aria-label': `Answer channel ${calling}` },
    }]),
  ]
}

/** The whole hidden page for one picture. */
export function describe(view: PanelView, picture: Picture): Widget {
  const { state } = view
  const find: Find = (matches) => {
    const area = picture.areas.findLast(({ target }) => matches(target))
    return area === undefined ? null : boxOf(area)
  }
  const focusId = state.find === null && state.focus.kind === 'dial' ? null : focusedRow(state)?.id ?? null
  const rows = reachableRows(state).flatMap((id) => {
    const row = rowOf(id)
    return row === undefined ? [] : [rowWidget(row, view, find, id === focusId)]
  })
  const searching = state.find !== null
  const body: Widget = searching
    ? { key: 'results', tag: 'div', box: null, attrs: { role: 'group', 'aria-label': 'Results', id: 'rt-panel-rows' }, children: rows }
    : { key: 'rows', tag: 'div', box: null, attrs: { role: 'tabpanel', id: 'rt-panel-rows', 'aria-labelledby': tabId(state.page) }, children: rows }
  const search: Widget[] = state.find === null ? [] : [{
    key: 'find', tag: 'input', box: find((target) => target.kind === 'find'), focus: state.recorder === null && state.restore === null,
    attrs: {
      type: 'text', role: 'searchbox', 'aria-label': 'Find', readonly: '', 'aria-controls': 'rt-panel-rows', value: state.find.text,
      ...(focusId === null ? {} : { 'aria-activedescendant': rowElementId(focusId) }),
    },
  }]
  return {
    key: 'dialog', tag: 'div', box: null,
    attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Settings', 'data-testid': 'settings', 'data-page': state.page, class: 'rt-panel' },
    children: [...(searching ? search : [tabs(view, find)]), body, ...question(view, find), ...footer(view, picture, find)],
  }
}
