import { COMMANDS, isCommandId, type CommandId } from './commands'

/** Programmable keys on the chassis, numbered from 1, left to right. */
export const BUTTON_COUNT = 5
/** The most a key types. */
export const MAX_BUTTON_TEXT = 512
/** Letters that fit above a key. */
export const LEGEND_LENGTH = 6

/** A key may stand for any command but the ones that press keys: it would press itself. */
export type ButtonCommand = Exclude<CommandId, `button-${number}`>

export type ButtonAction =
  | null
  | { readonly command: ButtonCommand }
  /** Typed into the shell of the channel shown, with Return behind it when `run` is set. */
  | { readonly text: string; readonly run: boolean }

export type Buttons = readonly ButtonAction[]

export const DEFAULT_BUTTONS: Buttons = [
  { command: 'channel-new' }, { command: 'find' }, { command: 'radar' }, { command: 'degauss' }, { command: 'full-screen' },
]

const isButtonCommand = (value: unknown): value is ButtonCommand => isCommandId(value) && !value.startsWith('button-')

/** Every command a key can stand for, in the order of the table. */
export const BUTTON_COMMANDS = (Object.keys(COMMANDS) as CommandId[]).filter(isButtonCommand)

/** One line of printable text: a line end would run half of it. */
export const cleanButtonText = (text: string): string =>
  // Half of a letter that the limit has cut in two goes as well.
  text.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, '').slice(0, MAX_BUTTON_TEXT).replace(/[\uD800-\uDBFF]$/, '')

/** What a key with this text does: nothing when it is only blanks, which nobody could see. */
export function typing(text: string, run: boolean): ButtonAction {
  const clean = cleanButtonText(text)
  return clean.trim() === '' ? null : { text: clean, run }
}

export const isSameAction = (a: ButtonAction, b: ButtonAction): boolean => {
  if (a === null || b === null) return a === b
  if ('command' in a) return 'command' in b && a.command === b.command
  return 'text' in b && a.text === b.text && a.run === b.run
}

function sanitizeAction(value: unknown, fallback: ButtonAction): ButtonAction {
  if (value === null) return null
  if (typeof value !== 'object') return fallback
  if ('command' in value) return isButtonCommand(value.command) ? { command: value.command } : fallback
  if (!('text' in value) || typeof value.text !== 'string') return fallback
  return typing(value.text, 'run' in value && value.run === true)
}

/** Returns `base` itself when nothing changes, so that settings can be compared by identity. */
export function sanitizeButtons(value: unknown, base: Buttons): Buttons {
  if (value === base || !Array.isArray(value)) return base
  const wanted: readonly unknown[] = value
  const next = base.map((action, index) => (index < wanted.length ? sanitizeAction(wanted[index], action) : action))
  return next.every((action, index) => isSameAction(action, base[index] ?? null)) ? base : next
}
