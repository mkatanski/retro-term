/** The parts of a KeyboardEvent that make a shortcut. */
export interface KeyPress {
  /** Physical key, e.g. "KeyE": with Option held, `key` is a special character. */
  readonly code: string
  readonly key: string
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
}

/** Why a combination cannot be used. */
export type AcceleratorProblem = 'incomplete' | 'needs-command' | 'reserved'

/** Spelling and order used everywhere: in the settings file, in the menu and for comparing. */
const MODIFIERS = ['Cmd', 'Ctrl', 'Alt', 'Shift'] as const
type Modifier = (typeof MODIFIERS)[number]

const NAMED_CODES: Readonly<Record<string, string>> = {
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backquote: '`',
  Space: 'Space', Tab: 'Tab', Enter: 'Enter', Escape: 'Esc', Backspace: 'Backspace', Delete: 'Delete',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
}
const KEY_NAMES = new Set([...Object.values(NAMED_CODES)])
const PLAIN_KEY = /^(?:[A-Z0-9]|F(?:[1-9]|1\d|20))$/
const HIGH_FUNCTION_KEY = /^F(?:1[3-9]|20)$/

const OF_MACOS: ReadonlySet<string> = new Set(['Cmd+Q', 'Cmd+H', 'Cmd+Alt+H', 'Cmd+Tab', 'Cmd+Shift+Tab', 'Cmd+Space'])
/** They edit the line in the shell (INPUT-01). */
const OF_THE_LINE: ReadonlySet<string> = new Set(['Cmd+Left', 'Cmd+Right', 'Cmd+Backspace'])

/** Quitting, hiding and the like, which work whatever the app shows. */
export const belongsToMacOS = (accelerator: string): boolean => OF_MACOS.has(accelerator)

const isModifier = (part: string): part is Modifier => MODIFIERS.some((modifier) => modifier === part)

const join = (held: ReadonlySet<Modifier>, key: string): string => [...MODIFIERS.filter((modifier) => held.has(modifier)), key].join('+')

/** Brings an accelerator into the canonical spelling; null when it is not one. */
export function parseAccelerator(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 40) return null
  const parts = value.split('+')
  const key = parts.pop() ?? ''
  if (!PLAIN_KEY.test(key) && !KEY_NAMES.has(key)) return null
  if (!parts.every(isModifier) || new Set(parts).size !== parts.length) return null
  return join(new Set(parts.filter(isModifier)), key)
}

/** Null while only modifiers are held, and for keys that cannot be part of a shortcut. */
export function acceleratorOf({ code, metaKey, ctrlKey, altKey, shiftKey }: KeyPress): string | null {
  const key = /^Key([A-Z])$/.exec(code)?.[1] ?? /^Digit(\d)$/.exec(code)?.[1] ?? NAMED_CODES[code] ?? (PLAIN_KEY.test(code) ? code : null)
  if (key === null) return null
  const held = new Set<Modifier>()
  if (metaKey) held.add('Cmd')
  if (ctrlKey) held.add('Ctrl')
  if (altKey) held.add('Alt')
  if (shiftKey) held.add('Shift')
  return join(held, key)
}

/**
 * A shortcut must not take keys from the shell: Ctrl+letter is a control character and Option+letter types Polish
 * (INPUT-02). So it holds Cmd, or Ctrl and Option, or is Ctrl+Tab, or one of the function keys no program knows.
 */
export function acceleratorProblem(accelerator: string): AcceleratorProblem | null {
  const parts = accelerator.split('+')
  const key = parts.at(-1) ?? ''
  const holds = (modifier: Modifier): boolean => parts.slice(0, -1).includes(modifier)
  if (parseAccelerator(accelerator) === null) return 'incomplete'
  if (belongsToMacOS(accelerator) || OF_THE_LINE.has(accelerator)) return 'reserved'
  const safe = holds('Cmd') || (holds('Ctrl') && (holds('Alt') || key === 'Tab')) || HIGH_FUNCTION_KEY.test(key)
  return safe ? null : 'needs-command'
}
