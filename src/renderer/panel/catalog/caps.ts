/** Names on key caps. Words, because the font has no signs for the modifiers. */
const CAP_NAMES: Readonly<Record<string, string>> = {
  Cmd: 'CMD', Ctrl: 'CTRL', Alt: 'OPT', Shift: 'SHIFT', Space: 'SPACE', Tab: 'TAB', Enter: 'RET', Esc: 'ESC',
  Backspace: 'DEL', Delete: 'FDEL', Up: 'UP', Down: 'DOWN', Left: 'LEFT', Right: 'RIGHT', Home: 'HOME', End: 'END', PageUp: 'PGUP', PageDown: 'PGDN',
}
/** The order in which caps stand; the canonical spelling begins with Cmd. */
const CAP_ORDER = ['Ctrl', 'Alt', 'Cmd', 'Shift'] as const
const SPOKEN: Readonly<Record<string, string>> = {
  Cmd: 'Command', Ctrl: 'Control', Alt: 'Option', Shift: 'Shift', Enter: 'Return', Esc: 'Escape', Backspace: 'Delete', Delete: 'Forward Delete',
  PageUp: 'Page Up', PageDown: 'Page Down', '-': 'Minus', '=': 'Equals', '[': 'Left Bracket', ']': 'Right Bracket', '\\': 'Backslash', ';': 'Semicolon',
  "'": 'Quote', ',': 'Comma', '.': 'Period', '/': 'Slash', '`': 'Backquote',
}
/** As `aria-keyshortcuts` spells them. */
const ARIA: Readonly<Record<string, string>> = {
  Cmd: 'Meta', Ctrl: 'Control', Alt: 'Alt', Shift: 'Shift', Esc: 'Escape', Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight',
}

export const MODIFIERS = ['Cmd', 'Ctrl', 'Alt', 'Shift'] as const
export type Modifier = (typeof MODIFIERS)[number]
export const isModifier = (part: string): part is Modifier => MODIFIERS.some((modifier) => modifier === part)

/** The parts of an accelerator in the order of the caps: CTRL OPT CMD SHIFT, then the key. */
export function partsOf(accelerator: string): string[] {
  const parts = accelerator.split('+')
  // "Cmd++" does not exist: no key is called "+".
  const held = parts.filter(isModifier)
  const keys = parts.filter((part) => !isModifier(part))
  return [...CAP_ORDER.filter((modifier) => held.includes(modifier)), ...keys]
}

export const capName = (part: string): string => CAP_NAMES[part] ?? part
export const capsOf = (accelerator: string): string[] => partsOf(accelerator).map(capName)
/** `CMD SHIFT D`, or `NONE`. */
export const capsText = (accelerator: string | null): string => (accelerator === null ? 'NONE' : capsOf(accelerator).join(' '))
/** `CMD+SHIFT+D`, as the overview prints it. */
export const plusText = (accelerator: string | null): string => (accelerator === null ? 'NONE' : capsOf(accelerator).join('+'))
/** "Command Shift D". */
export const spokenShortcut = (accelerator: string | null): string =>
  accelerator === null ? 'No shortcut' : partsOf(accelerator).map((part) => SPOKEN[part] ?? part).join(' ')
export const ariaShortcut = (accelerator: string): string => partsOf(accelerator).map((part) => ARIA[part] ?? part).join('+')
/** The canonical accelerator of some modifiers and a key. */
export const accelerator = (held: readonly Modifier[], key: string): string => [...MODIFIERS.filter((modifier) => held.includes(modifier)), key].join('+')
