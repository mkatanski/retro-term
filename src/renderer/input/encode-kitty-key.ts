import { KeyboardFlag } from '../terminal/keyboard-protocol'
import type { TerminalModes } from '../terminal/modes'
import { belongsToInputMethod, encodeKey, isNamedKey, type KeyLike } from './encode-key'
import { functionalKey, isModifierKey, keypadKey, modifierKey, type FunctionalKey } from './functional-keys'
import { US_LAYOUT, type KeyboardLayout } from './keyboard-layout'

export type KeyAction = 'press' | 'repeat' | 'release'

/** What the kitty keyboard protocol tells of a key besides the rest. */
export interface KittyKey extends KeyLike {
  readonly isNumpad: boolean
  readonly capsLock: boolean
  readonly numLock: boolean
}

type KeyModes = Pick<TerminalModes, 'applicationCursor' | 'keyboardFlags'>

/** Any of these makes sequences out of keys; the others only say more in a sequence. */
const REPORTING = KeyboardFlag.Disambiguate | KeyboardFlag.EventTypes | KeyboardFlag.AllKeys
const ACTIONS: Readonly<Record<KeyAction, number>> = { press: 1, repeat: 2, release: 3 }
/** A program that has died without a word must leave a shell in which `reset` can be typed. */
const LIFELINE: readonly string[] = ['Enter', 'Tab', 'Backspace']
/** With Cmd they edit the line, see encodeKey. */
const LINE_KEYS: readonly string[] = ['ArrowLeft', 'ArrowRight', 'Backspace']

/** Of a text of one character; else undefined. */
function onlyCodePoint(text: string | undefined): number | undefined {
  const [first, ...others] = text ?? ''
  return others.length === 0 ? first?.codePointAt(0) : undefined
}

/** Held together with an Option key that is Alt (INPUT-21). */
const hasAlt = ({ altKey, isAlt }: KittyKey): boolean => altKey && isAlt === true

/** What the key types, if anything. Option only chooses the character (INPUT-02). */
const textOf = (event: KittyKey): string | null => (event.ctrlKey || event.metaKey || hasAlt(event) || isNamedKey(event.key) ? null : event.key)

/** The character on the key itself, as nothing but this key would type it. */
function plainCharacter(event: KittyKey, layout: KeyboardLayout): string {
  const { key, code, shiftKey, altKey } = event
  const small = key.toLowerCase()
  const isOwn = !altKey || hasAlt(event) || textOf(event) !== null
  if (isOwn && (!shiftKey || small !== key)) return small
  if (isOwn && altKey && !hasAlt(event)) return key
  return layout(code) ?? small
}

/** `code:shifted:base` */
function characterField(event: KittyKey, withAlternates: boolean, layout: KeyboardLayout): string | null {
  const plain = plainCharacter(event, layout)
  const code = onlyCodePoint(plain)
  if (code === undefined) return null
  if (!withAlternates) return String(code)
  const large = plain.toUpperCase()
  const shifted = event.shiftKey ? onlyCodePoint(large === plain ? event.key : large) : undefined
  const base = onlyCodePoint(US_LAYOUT(event.code))
  const shiftedField = shifted === undefined || shifted === code ? '' : String(shifted)
  if (base !== undefined && base !== code) return `${code}:${shiftedField}:${base}`
  return shiftedField === '' ? String(code) : `${code}:${shiftedField}`
}

function modifierField(event: KittyKey, usesUpOption: boolean, withLocks: boolean): number {
  const { shiftKey, altKey, ctrlKey, metaKey, capsLock, numLock } = event
  const locks = withLocks ? (capsLock ? 64 : 0) + (numLock ? 128 : 0) : 0
  return 1 + (shiftKey ? 1 : 0) + (altKey && !usesUpOption ? 2 : 0) + (ctrlKey ? 4 : 0) + (metaKey ? 8 : 0) + locks
}

interface Parts {
  readonly key: string
  readonly modifiers: number
  readonly action: number
  readonly text: string
  readonly final: string
}

function sequence({ key, modifiers, action, text, final }: Parts): string {
  const how = action > 1 ? `${modifiers}:${action}` : modifiers > 1 ? String(modifiers) : ''
  const fields = text !== '' ? [key, how, text] : how !== '' ? [key, how] : key === '1' ? [] : [key]
  return `\x1b[${fields.join(';')}${final}`
}

const codePoints = (text: string): string => Array.from(text, (character) => character.codePointAt(0)).join(':')

/**
 * What a key sends to a program that has asked for the kitty keyboard protocol, or null when it is not to hear of it or
 * the key belongs to somebody else. Without flags it is encodeKey().
 */
export function encodeKittyKey(event: KittyKey, action: KeyAction, modes: KeyModes, layout: KeyboardLayout): string | null {
  const has = (flag: number): boolean => (modes.keyboardFlags & flag) !== 0
  const isRelease = action === 'release'
  if (belongsToInputMethod(event) || (isRelease && !has(KeyboardFlag.EventTypes))) return null
  const old = (): string | null => (isRelease ? null : encodeKey(event, modes))
  if (!has(REPORTING)) return old()

  const everyKey = has(KeyboardFlag.AllKeys)
  const toldApart = everyKey || has(KeyboardFlag.Disambiguate)
  const text = textOf(event)
  if (!everyKey) {
    if (isModifierKey(event)) return null
    if (text !== null && !isRelease) return text
    if (LIFELINE.includes(event.key) && !(event.isNumpad && toldApart)) return old()
    if (event.metaKey && LINE_KEYS.includes(event.key)) return old()
    // Only held and released keys were asked for: what has one of the old codes keeps it when it is pressed.
    if (!toldApart && action === 'press' && (event.key === 'Escape' || ((event.ctrlKey || hasAlt(event)) && !isNamedKey(event.key)))) return old()
  }

  const named: FunctionalKey | undefined = (event.isNumpad && toldApart ? keypadKey(event) : undefined) ?? modifierKey(event) ?? functionalKey(event)
  if (named === undefined && isNamedKey(event.key)) return null
  const key = named === undefined ? characterField(event, has(KeyboardFlag.Alternates), layout) : String(named.number)
  if (key === null) return null
  return sequence({
    key,
    // A lock must not turn Ctrl+C into something else for a program that does not expect it.
    modifiers: modifierField(event, text !== null, everyKey || named !== undefined),
    action: has(KeyboardFlag.EventTypes) ? ACTIONS[action] : ACTIONS.press,
    text: text !== null && !isRelease && everyKey && has(KeyboardFlag.Text) ? codePoints(text) : '',
    final: named?.final ?? 'u',
  })
}

/** Text that no key stands for: from an input method, a dead key, the emoji picker or dictation. */
export function encodeKittyText(text: string, keyboardFlags: number): string {
  const wanted = KeyboardFlag.AllKeys | KeyboardFlag.Text
  if ((keyboardFlags & wanted) !== wanted || text === '' || /\p{Cc}/u.test(text)) return text
  return sequence({ key: '0', modifiers: 1, action: ACTIONS.press, text: codePoints(text), final: 'u' })
}
