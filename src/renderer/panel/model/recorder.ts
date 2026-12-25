import { acceleratorOf, acceleratorProblem } from '@shared/accelerator'
import { assignShortcut, commandInfo, commandWith } from '@shared/commands'
import { accelerator, capsText, isModifier, MODIFIERS, type Modifier } from '../catalog/caps'
import { rowOf } from '../catalog/rows'
import { shortcutOf } from '../catalog/values'
import { commit, say } from './change'
import { out, type ButtonId, type KeyInput, type Out } from './events'
import type { PanelState, RecorderState } from './state'

const MODIFIER_KEYS = new Set(['Meta', 'Control', 'Alt', 'Shift', 'AltGraph', 'OS'])
export const isModifierKey = ({ key }: KeyInput): boolean => MODIFIER_KEYS.has(key)

export function modifiersOf({ metaKey, ctrlKey, altKey, shiftKey }: KeyInput): Modifier[] {
  const down: Readonly<Record<Modifier, boolean>> = { Cmd: metaKey, Ctrl: ctrlKey, Alt: altKey, Shift: shiftKey }
  return MODIFIERS.filter((modifier) => down[modifier])
}

const bare = (key: KeyInput): boolean => modifiersOf(key).length === 0

export function openRecorder(state: PanelState, row: string): PanelState {
  return {
    ...state, typed: null, hover: null, hoverKey: null, scroll: null, message: null,
    recorder: { row, mode: 'waiting', held: [], latched: [], pressed: null, problem: null, owner: null, choice: 'move' },
  }
}

const closed = (state: PanelState): PanelState => ({ ...state, recorder: null, hoverKey: null })

const commandOf = (recorder: RecorderState): ReturnType<typeof commandInfo> | null => {
  const row = rowOf(recorder.row)
  return row?.kind === 'shortcut' ? commandInfo(row.command) : null
}

/** Saves and closes the drawer. `shortcut` null means none. */
function save(state: PanelState, recorder: RecorderState, shortcut: string | null, t: number): Out {
  const command = commandOf(recorder)
  const row = rowOf(recorder.row)
  if (command === null || row === undefined) return out(closed(state))
  if (shortcut === shortcutOf(command.id, state.settings)) return out(closed(state))
  const loser = shortcut === null ? null : commandWith(shortcut, state.settings.shortcuts)
  const done = commit(closed(state), { shortcuts: assignShortcut(state.settings.shortcuts, command.id, shortcut) }, recorder.row, t)
  const lost = loser === null || loser === command.id ? '' : ` ${commandInfo(loser).label.toUpperCase()} has no shortcut.`
  const text = shortcut === null ? `${row.label} has no shortcut.` : `${row.label} is now ${capsText(shortcut)}.${lost}`
  return { ...done, state: say(done.state, text, t) }
}

/**
 * A key was pressed or clicked and completes a shortcut: refused, taken, or saved. Clicked modifiers were meant for
 * this one shortcut, so they come up again with it.
 */
function complete(state: PanelState, before: RecorderState, key: string, held: readonly Modifier[], t: number): Out {
  const pressed = accelerator(MODIFIERS.filter((modifier) => held.includes(modifier) || before.latched.includes(modifier)), key)
  const recorder: RecorderState = { ...before, held, latched: [] }
  const problem = acceleratorProblem(pressed)
  if (problem !== null) {
    return out({ ...state, recorder: { ...recorder, mode: 'refused', pressed, problem: problem === 'reserved' ? 'reserved' : 'needs-command', owner: null } })
  }
  const owner = commandWith(pressed, state.settings.shortcuts)
  if (owner === null || owner === commandOf(recorder)?.id) return save(state, recorder, pressed, t)
  return out({ ...state, recorder: { ...recorder, mode: 'taken', pressed, problem: null, owner, choice: 'move' } })
}

const toggled = (choice: RecorderState['choice']): RecorderState['choice'] => (choice === 'move' ? 'leave' : 'move')

export function recorderKey(state: PanelState, recorder: RecorderState, key: KeyInput, t: number): Out {
  const held = modifiersOf(key)
  if (isModifierKey(key)) {
    // A question stays while the hand looks for the next shortcut.
    if (recorder.mode === 'taken') return out({ ...state, recorder: { ...recorder, held } })
    return out({ ...state, recorder: { ...recorder, mode: 'holding', held, pressed: null, problem: null } })
  }
  const pressed = acceleratorOf(key)
  if (pressed === null) return out(state)
  if (recorder.mode === 'taken') {
    if (bare(key) && (key.code === 'Enter' || key.code === 'Space')) return key.repeat ? out(state) : recorderButton(state, recorder, recorder.choice, t)
    if (bare(key) && (key.code === 'ArrowLeft' || key.code === 'ArrowRight' || key.code === 'Tab')) return out({ ...state, recorder: { ...recorder, choice: toggled(recorder.choice) } })
    if (bare(key) && key.code === 'Escape') return out(closed(state))
    if (pressed === recorder.pressed) return key.repeat ? out(state) : save(state, recorder, pressed, t)
  } else if (bare(key)) {
    if (key.code === 'Escape') return out(closed(state))
    if (key.code === 'Backspace' || key.code === 'Delete') return save(state, recorder, null, t)
  }
  if (key.repeat) return out(state)
  return complete(state, recorder, pressed.split('+').at(-1) ?? '', held, t)
}

export function recorderKeyUp(state: PanelState, recorder: RecorderState, key: KeyInput): PanelState {
  return released(state, recorder, modifiersOf(key))
}

function released(state: PanelState, recorder: RecorderState, held: readonly Modifier[]): PanelState {
  const idle = held.length === 0 && recorder.latched.length === 0
  return { ...state, recorder: { ...recorder, held, mode: recorder.mode === 'holding' && idle ? 'waiting' : recorder.mode } }
}

/** The window lost the keyboard: no key is held any more as far as anyone can tell. */
export const recorderBlur = (state: PanelState, recorder: RecorderState): PanelState => released(state, recorder, [])

/** A click on the drawn keyboard: a modifier latches, a key completes the shortcut. */
export function recorderCap(state: PanelState, recorder: RecorderState, key: string, t: number): Out {
  if (isModifier(key)) {
    const latched = recorder.latched.includes(key) ? recorder.latched.filter((other) => other !== key) : [...recorder.latched, key]
    const mode = latched.length > 0 || recorder.held.length > 0 ? 'holding' : 'waiting'
    return out({ ...state, recorder: { ...recorder, latched, mode, pressed: null, problem: null, owner: null } })
  }
  return complete(state, recorder, key, recorder.held, t)
}

export function recorderButton(state: PanelState, recorder: RecorderState, button: ButtonId, t: number): Out {
  switch (button) {
    case 'move': return recorder.mode === 'taken' && recorder.pressed !== null ? save(state, recorder, recorder.pressed, t) : out(state)
    case 'clear': return recorder.mode === 'taken' ? out(state) : save(state, recorder, null, t)
    case 'leave':
    case 'cancel': return out(closed(state))
    default: return out(state)
  }
}
