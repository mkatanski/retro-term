import type { TerminalModes } from '../terminal/modes'

/** The part of a KeyboardEvent that decides what is sent. */
export interface KeyLike {
  readonly key: string
  readonly code: string
  readonly keyCode: number
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
  readonly metaKey: boolean
  readonly isComposing: boolean
  /** The Option key that is held is Alt (INPUT-21); `key` is then what the key types without it. */
  readonly isAlt?: boolean
}

const ESC = '\x1b'
const CSI = `${ESC}[`
const SS3 = `${ESC}O`

/** What Chromium reports for a key that an input method has taken over. */
const IME_KEY_CODE = 229

/** Final byte of `CSI 1 ; m X`; unmodified in application mode they are `SS3 X`. */
const CURSOR_KEYS: Readonly<Record<string, string>> = {
  ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D', Home: 'H', End: 'F',
}
/** Like the cursor keys, but `SS3 X` in both modes. */
const PF_KEYS: Readonly<Record<string, string>> = { F1: 'P', F2: 'Q', F3: 'R', F4: 'S' }
/** Number in `CSI n ; m ~`. */
const TILDE_KEYS: Readonly<Record<string, number>> = {
  Insert: 2, Delete: 3, PageUp: 5, PageDown: 6,
  F5: 15, F6: 17, F7: 18, F8: 19, F9: 20, F10: 21, F11: 23, F12: 24,
}
/** xterm's control characters outside a to z. */
const CONTROL_KEYS: Readonly<Record<string, string>> = {
  ' ': '\0', '@': '\0', '2': '\0', '[': ESC, '3': ESC, '\\': '\x1c', '4': '\x1c', ']': '\x1d', '5': '\x1d',
  '^': '\x1e', '6': '\x1e', '_': '\x1f', '/': '\x1f', '7': '\x1f', '?': '\x7f', '8': '\x7f',
}
/** Readline's line movement, which is what Cmd with these keys does in every macOS text field. */
const LINE_EDITING: Readonly<Record<string, string>> = { ArrowLeft: '\x01', ArrowRight: '\x05', Backspace: '\x15' }
/** Readline's word movement. */
const WORD_EDITING: Readonly<Record<string, string>> = { ArrowLeft: `${ESC}b`, ArrowRight: `${ESC}f`, Backspace: `${ESC}\x7f`, Enter: `${ESC}\r` }

/** Named keys that stand for one character. */
const ALT_KEYS: readonly string[] = ['Enter', 'Tab', 'Escape', 'Backspace']

/** Every key that produces no text has a capitalised ASCII name: Enter, F5, Dead, Unidentified. */
export const isNamedKey = (key: string): boolean => /^[A-Z][A-Za-z0-9]+$/.test(key)

/** Dead keys and input methods get their text through the textarea (INPUT-03). */
export const belongsToInputMethod = ({ isComposing, keyCode }: KeyLike): boolean => isComposing || keyCode === IME_KEY_CODE

function encodeControl({ key, code }: KeyLike): string {
  const letter = /^[a-z]$/i.test(key) ? key : /^Key([A-Z])$/.exec(code)?.[1]
  if (letter !== undefined) return String.fromCharCode(letter.toUpperCase().charCodeAt(0) - 64)
  return CONTROL_KEYS[key] ?? key
}

function encodeNamedKey({ key, ctrlKey, altKey, shiftKey }: KeyLike, applicationCursor: boolean): string | null {
  switch (key) {
    // LF is Enter to shells, vim and less, and a new line inside the prompt of Claude Code.
    case 'Enter': return shiftKey && !ctrlKey ? '\n' : '\r'
    case 'Tab': return shiftKey ? `${CSI}Z` : '\t'
    case 'Escape': return ESC
    case 'Backspace': return ctrlKey ? '\b' : '\x7f'
  }
  const modifier = 1 + (shiftKey ? 1 : 0) + (altKey ? 2 : 0) + (ctrlKey ? 4 : 0)
  const cursorKey = CURSOR_KEYS[key]
  const final = cursorKey ?? PF_KEYS[key]
  if (final !== undefined) {
    if (modifier > 1) return `${CSI}1;${modifier}${final}`
    return (cursorKey === undefined || applicationCursor ? SS3 : CSI) + final
  }
  const number = TILDE_KEYS[key]
  if (number === undefined) return null
  return modifier > 1 ? `${CSI}${number};${modifier}~` : `${CSI}${number}~`
}

/**
 * The bytes a key press sends to the PTY, or null when the menu, the browser or an input method owns it.
 * Option is not Meta: with a character key it only selects the character, which arrives in `key`. Unless the user has
 * made it an Alt: then it is ESC before the letter.
 */
export function encodeKey(event: KeyLike, modes: Pick<TerminalModes, 'applicationCursor'>): string | null {
  const { key, ctrlKey, altKey, shiftKey, metaKey } = event
  if (belongsToInputMethod(event)) return null
  if (metaKey) return ctrlKey || altKey || shiftKey ? null : (LINE_EDITING[key] ?? null)
  const isAlt = altKey && event.isAlt === true
  if (!isNamedKey(key)) return (isAlt ? ESC : '') + (ctrlKey ? encodeControl(event) : key)
  if (isAlt && ALT_KEYS.includes(key)) return `${ESC}${encodeNamedKey({ ...event, altKey: false }, false) ?? ''}`
  if (altKey && !ctrlKey && !shiftKey) {
    const word = WORD_EDITING[key]
    if (word !== undefined) return word
  }
  return encodeNamedKey(event, modes.applicationCursor)
}
