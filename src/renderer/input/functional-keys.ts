import type { KeyLike } from './encode-key'

/** What stands for a key in `CSI number ; ... final`. */
export interface FunctionalKey {
  readonly number: number
  readonly final: string
}

const letter = (final: string): FunctionalKey => ({ number: 1, final })
const tilde = (number: number): FunctionalKey => ({ number, final: '~' })
const unicode = (number: number): FunctionalKey => ({ number, final: 'u' })

const FIRST_HIGH_FUNCTION_KEY = 57376

/** By DOM `key`: the table of the kitty keyboard protocol, as far as a Mac has the keys. */
const BY_NAME: Readonly<Record<string, FunctionalKey>> = {
  Escape: unicode(27), Enter: unicode(13), Tab: unicode(9), Backspace: unicode(127),
  Insert: tilde(2), Delete: tilde(3), PageUp: tilde(5), PageDown: tilde(6),
  ArrowUp: letter('A'), ArrowDown: letter('B'), ArrowRight: letter('C'), ArrowLeft: letter('D'), Home: letter('H'), End: letter('F'),
  // F3 is no letter: `CSI R` is also how a terminal tells where its cursor is.
  F1: letter('P'), F2: letter('Q'), F3: tilde(13), F4: letter('S'),
  F5: tilde(15), F6: tilde(17), F7: tilde(18), F8: tilde(19), F9: tilde(20), F10: tilde(21), F11: tilde(23), F12: tilde(24),
  ...Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`F${13 + index}`, unicode(FIRST_HIGH_FUNCTION_KEY + index)])),
  ScrollLock: unicode(57359), NumLock: unicode(57360), PrintScreen: unicode(57361), Pause: unicode(57362), ContextMenu: unicode(57363),
}

/** By DOM `code`. Super is what the protocol calls Cmd. */
const MODIFIERS: Readonly<Record<string, FunctionalKey>> = {
  CapsLock: unicode(57358),
  ShiftLeft: unicode(57441), ControlLeft: unicode(57442), AltLeft: unicode(57443), MetaLeft: unicode(57444),
  ShiftRight: unicode(57447), ControlRight: unicode(57448), AltRight: unicode(57449), MetaRight: unicode(57450),
}

const KEYPAD_SIGNS: Readonly<Record<string, FunctionalKey>> = {
  ...Object.fromEntries(Array.from({ length: 10 }, (_, digit) => [`Numpad${digit}`, unicode(57399 + digit)])),
  NumpadDecimal: unicode(57409), NumpadDivide: unicode(57410), NumpadMultiply: unicode(57411), NumpadSubtract: unicode(57412),
  NumpadAdd: unicode(57413), NumpadEnter: unicode(57414), NumpadEqual: unicode(57415), NumpadComma: unicode(57416),
  NumLock: unicode(57360),
}
const KEYPAD_MOVES: Readonly<Record<string, FunctionalKey>> = {
  ArrowLeft: unicode(57417), ArrowRight: unicode(57418), ArrowUp: unicode(57419), ArrowDown: unicode(57420),
  PageUp: unicode(57421), PageDown: unicode(57422), Home: unicode(57423), End: unicode(57424), Insert: unicode(57425), Delete: unicode(57426),
}

export const isModifierKey = ({ key, code }: Pick<KeyLike, 'key' | 'code'>): boolean => key === 'CapsLock' || (code in MODIFIERS && code !== 'CapsLock')

export const modifierKey = ({ key, code }: Pick<KeyLike, 'key' | 'code'>): FunctionalKey | undefined => MODIFIERS[key === 'CapsLock' ? key : code]

export const functionalKey = ({ key }: Pick<KeyLike, 'key'>): FunctionalKey | undefined => BY_NAME[key]

/** A key of the keypad, which is another one than its double on the main keyboard. */
export const keypadKey = ({ key, code }: Pick<KeyLike, 'key' | 'code'>): FunctionalKey | undefined => KEYPAD_MOVES[key] ?? KEYPAD_SIGNS[code]
