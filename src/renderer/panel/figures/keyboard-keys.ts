import { acceleratorProblem } from '@shared/accelerator'
import { commandWith, type CommandId, type ShortcutOverrides } from '@shared/commands'
import { accelerator, isModifier, MODIFIERS, type Modifier } from '../catalog/caps'
import { rowOf } from '../catalog/rows'
import { shortcutOf } from '../catalog/values'
import type { PanelState } from '../model/state'

/** A key of the drawn keyboard: its name as in an accelerator and its width in columns. */
export type BoardKey = readonly [name: string, cols: number]

const single = (key: string): BoardKey => [key, 3]

/** The rows of the keyboard, each 44 columns. Keys that no shortcut can hold are spelled in lower case. */
export const BOARD: readonly (readonly BoardKey[])[] = [
  [['Esc', 5], ...Array.from({ length: 12 }, (_, index): BoardKey => [`F${index + 1}`, index < 9 ? 3 : 4])],
  [...[...'`1234567890-='].map(single), ['Backspace', 5]],
  [['Tab', 5], ...[...'QWERTYUIOP[]\\'].map(single)],
  [['caps', 6], ...[..."ASDFGHJKL;'"].map(single), ['Enter', 5]],
  [['Shift', 7], ...[...'ZXCVBNM,./'].map(single), ['Shift', 7]],
  [['fn', 4], ['Ctrl', 6], ['Alt', 5], ['Cmd', 5], ['Space', 10], ['Cmd', 5], ['Left', 3], ['Up', 3], ['Right', 3]],
]
export const BOARD_COLS = 44
/** The function keys that no program knows: they need no modifier. */
export const HIGH_KEYS: readonly BoardKey[] = Array.from({ length: 8 }, (_, index): BoardKey => [`F${index + 13}`, 4])

export type KeyStanding = 'plain' | 'free' | 'taken' | 'refused' | 'held' | 'dead'

/** What the keyboard is drawn for: the modifiers that count and the key that is pressed. */
export interface BoardState {
  readonly held: readonly Modifier[]
  readonly pressed: string | null
  readonly overrides: ShortcutOverrides
  /** The command that is being looked at; its own shortcut does not count as taken. */
  readonly command: CommandId | null
}

/** The modifiers and the key the keyboard shows: of the recorder, else what was looked up, else the shortcut of the row. */
export function boardState(state: PanelState, rowId: string | null): BoardState {
  const overrides = state.settings.shortcuts
  const { recorder } = state
  const row = rowOf(recorder?.row ?? rowId ?? '')
  const command = row?.kind === 'shortcut' ? row.command : null
  const own = command === null ? null : shortcutOf(command, state.settings)
  const shown = recorder === null ? state.find?.looked ?? own : recorder.pressed
  if (shown !== null) {
    const parts = shown.split('+')
    return { held: MODIFIERS.filter((modifier) => parts.includes(modifier)), pressed: parts.at(-1) ?? null, overrides, command }
  }
  const held = recorder === null ? [] : MODIFIERS.filter((modifier) => recorder.held.includes(modifier) || recorder.latched.includes(modifier))
  return { held, pressed: null, overrides, command }
}

/** The command that has this key with the held modifiers; null when it is free or cannot be had. */
export function ownerOf(key: string, { held, overrides }: BoardState): CommandId | null {
  return isModifier(key) || key === key.toLowerCase() && key.length > 1 ? null : commandWith(accelerator(held, key), overrides)
}

export function standingOf(key: string, board: BoardState): KeyStanding {
  if (key === 'caps' || key === 'fn') return 'dead'
  if (isModifier(key)) return board.held.includes(key) ? 'held' : 'plain'
  if (key === board.pressed) return 'held'
  const combination = accelerator(board.held, key)
  const problem = acceleratorProblem(combination)
  // With nothing held every key is the shell's; saying so on each of them would say nothing.
  if (problem !== null) return board.held.length === 0 ? 'plain' : 'refused'
  const owner = commandWith(combination, board.overrides)
  return owner !== null && owner !== board.command ? 'taken' : 'free'
}

/** True when the held modifiers cannot make a shortcut with an ordinary key. */
export const belongsToShell = ({ held }: BoardState): boolean =>
  held.length > 0 && !held.includes('Cmd') && !(held.includes('Ctrl') && held.includes('Alt'))
