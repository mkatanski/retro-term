import { assignShortcut, commandWith, resetShortcut } from '@shared/commands'
import { capsText } from '../catalog/caps'
import type { Row } from '../catalog/rows'
import { actionOf, changesOf, choiceIndex, factoryPatch, factoryShortcut, shortcutOf, sliderValue, withAction } from '../catalog/values'
import { commit, say } from './change'
import { out, type Out } from './events'
import { askAboutAll, openPicker } from './picker'
import { openRecorder } from './recorder'
import type { PanelState } from './state'

const clamp = (value: number): number => Math.min(100, Math.max(0, value))

/** A slider goes to the next multiple of 5, with Shift by 1. */
export function stepSlider(value: number, direction: 1 | -1, fine: boolean): number {
  if (fine) return clamp(value + direction)
  return clamp(direction === 1 ? Math.floor(value / 5) * 5 + 5 : Math.ceil(value / 5) * 5 - 5)
}

export const setSlider = (state: PanelState, row: Row & { kind: 'slider' }, value: number, t: number): Out =>
  commit(state, { [row.key]: clamp(Math.round(value)) / 100 }, row.id, t)

export const setChoice = (state: PanelState, row: Row & { kind: 'choice' }, index: number, t: number): Out => {
  const value = row.values[Math.min(row.values.length - 1, Math.max(0, index))]
  return value === undefined ? out(state) : commit(state, { [row.key]: value }, row.id, t)
}

/** Left and Right on a row. KEYS has its own meaning for them. */
export function turn(state: PanelState, row: Row, direction: 1 | -1, fine: boolean, t: number): Out {
  switch (row.kind) {
    case 'slider': return setSlider(state, row, stepSlider(sliderValue(row, state.settings), direction, fine), t)
    case 'choice': return setChoice(state, row, choiceIndex(row, state.settings) + direction, t)
    case 'switch': return commit(state, { [row.key]: direction === 1 }, row.id, t)
    default: return out(state)
  }
}

/** Home and End on a slider or a choice. */
export function toEnd(state: PanelState, row: Row, edge: 'first' | 'last', t: number): Out | null {
  if (row.kind === 'slider') return setSlider(state, row, edge === 'first' ? 0 : 100, t)
  if (row.kind === 'choice') return setChoice(state, row, edge === 'first' ? 0 : row.values.length - 1, t)
  return null
}

/** Return on a row. Space does the same, but nothing on a slider. */
export function activate(state: PanelState, row: Row, t: number): Out {
  switch (row.kind) {
    case 'slider': return out({ ...state, typed: { row: row.id, text: '' } })
    case 'switch': return commit(state, { [row.key]: !state.settings[row.key] }, row.id, t)
    case 'choice': return setChoice(state, row, (choiceIndex(row, state.settings) + 1) % row.values.length, t)
    case 'shortcut': return out(openRecorder(state, row.id))
    case 'list': return row.key === 'servers' && state.servers.length === 0 ? out(state) : out(openPicker(state, row))
    case 'info': return row.page === 'service' ? out(say(state, 'Copied all the lines.', t), { type: 'copy' }) : out(state)
    case 'action':
      if (row.action === 'degauss') return out(state, { type: 'run', action: 'degauss' })
      if (row.action === 'restore') return changesOf(state.settings, state.servers).length === 0 ? out(state) : out({ ...state, scroll: null, restore: { openedAt: t, choice: 'keep' } })
      return out(state, { type: 'close' }, { type: 'run', action: row.action })
  }
}

/** R: the factory value of the row. A shortcut that another command holds meanwhile is asked for, not taken. */
export function reset(state: PanelState, row: Row, t: number): Out {
  if (row.kind === 'list' && row.key === 'servers') return out(state.servers.length === 0 ? state : askAboutAll(state, row, t))
  if (row.kind !== 'shortcut') {
    const patch = factoryPatch(row, state.settings)
    return patch === null ? out(state) : commit(state, patch, row.id, t)
  }
  const factory = factoryShortcut(row.command)
  if (factory === shortcutOf(row.command, state.settings)) return out(state)
  const owner = factory === null ? null : commandWith(factory, state.settings.shortcuts)
  if (owner !== null && owner !== row.command) {
    return out({ ...openRecorder(state, row.id), recorder: { row: row.id, mode: 'taken', held: [], latched: [], pressed: factory, problem: null, owner, choice: 'move' } })
  }
  const done = commit(state, { shortcuts: resetShortcut(state.settings.shortcuts, row.command) }, row.id, t)
  return { ...done, state: say(done.state, `${row.label} is now ${capsText(factory)}.`, t) }
}

/** Delete on a shortcut: none. On a key of the chassis: nothing. */
export function clear(state: PanelState, row: Row, t: number): Out {
  if (row.kind === 'list' && row.key === 'buttons') return actionOf(row, state.settings) === null ? out(state) : commit(state, withAction(state.settings, row, null), row.id, t)
  if (row.kind !== 'shortcut' || shortcutOf(row.command, state.settings) === null) return out(state)
  const done = commit(state, { shortcuts: assignShortcut(state.settings.shortcuts, row.command, null) }, row.id, t)
  return { ...done, state: say(done.state, `${row.label} has no shortcut.`, t) }
}
