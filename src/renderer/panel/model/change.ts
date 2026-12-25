import { isSameAction, type ButtonAction } from '@shared/buttons'
import { COMMAND_IDS, resolveShortcuts } from '@shared/commands'
import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from '@shared/settings'
import { capsText } from '../catalog/caps'
import { buttonRowId, keyRowId, rowOf } from '../catalog/rows'
import { shortcutOf, valueText } from '../catalog/values'
import { MESSAGE_SECONDS } from '../catalog/words'
import { out, type Out } from './events'
import { showRow } from './focus'
import { SAME_STEP_SECONDS, UNDO_STEPS, type PanelState, type Step } from './state'

type Key = keyof Settings

/** The subject of a step that changed everything: it is also the row that did it. */
const RESTORE = 'restore'

const sameShortcuts = (a: Settings, b: Settings): boolean => {
  const [was, now] = [resolveShortcuts(a.shortcuts), resolveShortcuts(b.shortcuts)]
  return COMMAND_IDS.every((id) => was[id] === now[id])
}
/** Places of the keys that do something else now. */
const changedButtons = ({ buttons: was }: Settings, { buttons: now }: Settings): number[] => {
  const at = (buttons: readonly ButtonAction[], index: number): ButtonAction => buttons[index] ?? null
  return Array.from({ length: Math.max(was.length, now.length) }, (_, index) => index).filter((index) => !isSameAction(at(was, index), at(now, index)))
}
const same = (key: Key, a: Settings, b: Settings): boolean => {
  if (key === 'shortcuts') return sameShortcuts(a, b)
  return key === 'buttons' ? changedButtons(a, b).length === 0 : a[key] === b[key]
}
const changedKeys = (a: Settings, b: Settings): Key[] => (Object.keys(a) as Key[]).filter((key) => !same(key, a, b))
const pick = (settings: Settings, keys: readonly Key[]): Partial<Settings> => Object.fromEntries(keys.map((key) => [key, settings[key]]))

export const say = (state: PanelState, text: string, t: number): PanelState => ({ ...state, message: { text, until: t + MESSAGE_SECONDS } })

/** Undo would change nothing: the value is back where it was before the step. */
const isIdle = ({ before, after }: Step): boolean =>
  changedKeys({ ...DEFAULT_SETTINGS, ...before }, { ...DEFAULT_SETTINGS, ...after }).length === 0

function remember(undo: readonly Step[], step: Step): Step[] {
  const last = undo.at(-1)
  const together = last?.subject === step.subject && last.drag === step.drag && (step.drag !== null || step.at - last.at < SAME_STEP_SECONDS)
  if (last === undefined || !together) return [...undo, step].slice(-UNDO_STEPS)
  const merged = { ...step, before: { ...step.before, ...last.before } }
  return isIdle(merged) ? undo.slice(0, -1) : [...undo.slice(0, -1), merged]
}

/** Takes the settings as they are now and notes what undo has to bring back. */
function adopt(state: PanelState, next: Settings, subject: string | null, t: number): PanelState {
  const keys = changedKeys(state.settings, next)
  if (keys.length === 0) return state.settings === next ? state : { ...state, settings: next }
  const steps = subject !== null
    ? [{ subject, before: pick(state.settings, keys), after: pick(next, keys), at: t, drag: state.drag?.id ?? null }]
    : keys.map((key): Step => ({ subject: subjectOf(key, state.settings, next), before: pick(state.settings, [key]), after: pick(next, [key]), at: t, drag: null }))
  return { ...state, settings: next, undo: steps.reduce(remember, state.undo), redo: [] }
}

/** The row that shows a setting somebody else changed. */
function subjectOf(key: Key, before: Settings, after: Settings): string {
  if (key === 'buttons') return buttonRowId(changedButtons(before, after)[0] ?? 0)
  if (key !== 'shortcuts') return key
  const command = COMMAND_IDS.find((id) => shortcutOf(id, before) !== shortcutOf(id, after))
  return command === undefined ? RESTORE : keyRowId(command)
}

/** A change made on this screen: it counts at once, is saved and can be undone. */
export function commit(state: PanelState, patch: Partial<Settings>, subject: string, t: number): Out {
  const next = sanitizeSettings({ ...state.settings, ...patch }, state.settings)
  const keys = changedKeys(state.settings, next)
  if (keys.length === 0) return out(state)
  return out(adopt(state, next, subject, t), { type: 'set', patch: pick(next, keys) })
}

/** A change from the chassis, a shortcut or another window. */
export const received = (state: PanelState, settings: Settings, t: number): PanelState => adopt(state, settings, null, t)

function describe(subject: string, settings: Settings, again: boolean): string {
  const row = subject === RESTORE ? undefined : rowOf(subject)
  if (row === undefined) return again ? 'Restored again.' : 'Your settings are back.'
  const value = row.kind === 'shortcut' ? capsText(shortcutOf(row.command, settings)) : valueText(row, settings)
  return again ? `${row.label} is ${value} again.` : `${row.label} is back at ${value}.`
}

function travel(state: PanelState, direction: 'undo' | 'redo', t: number): Out {
  const [from, to] = direction === 'undo' ? [state.undo, state.redo] : [state.redo, state.undo]
  const step = from.at(-1)
  if (step === undefined) return out(say(state, direction === 'undo' ? 'Nothing to undo.' : 'Nothing to redo.', t))
  const patch = direction === 'undo' ? step.before : step.after
  const settings = sanitizeSettings({ ...state.settings, ...patch }, state.settings)
  const moved = { ...state, settings, [direction]: from.slice(0, -1), [direction === 'undo' ? 'redo' : 'undo']: [...to, step] }
  const shown = showRow(moved, step.subject, t)
  return out(say(shown, describe(step.subject, settings, direction === 'redo'), t), { type: 'set', patch })
}

export const undo = (state: PanelState, t: number): Out => travel(state, 'undo', t)
export const redo = (state: PanelState, t: number): Out => travel(state, 'redo', t)
