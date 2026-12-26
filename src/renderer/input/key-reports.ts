import type { TerminalModes } from '../terminal/modes'
import { KeyboardFlag } from '../terminal/keyboard-protocol'
import { isNamedKey, type KeyLike } from './encode-key'
import { encodeKittyKey, type KittyKey } from './encode-kitty-key'
import { isModifierKey } from './functional-keys'
import { withoutOption, type KeyboardLayout } from './keyboard-layout'

export type KeyEventLike = KeyLike & Pick<KeyboardEvent, 'location' | 'repeat' | 'getModifierState'>

export interface KeyReport {
  readonly data: string
  /** False for a modifier, which on its own types nothing. */
  readonly isTyped: boolean
}

/** Follows the keys that are held, so that a program that asks for it hears of the end of each (KBD-01). */
export interface KeyReports {
  /** Null when the key is not for the terminal. `isAlt`: an Option key that is Alt is held (INPUT-21). */
  down(event: KeyEventLike, isAlt?: boolean): KeyReport | null
  /** '' when nobody wants to know. */
  up(event: KeyEventLike, isAlt?: boolean): string
  /** The keyboard goes to somebody else, who will hear of the releases. */
  letGo(): string
}

export interface KeyReportsOptions {
  readonly modes: () => Pick<TerminalModes, 'applicationCursor' | 'keyboardFlags'>
  readonly layout: KeyboardLayout
}

const NUMPAD = 3
const NOTHING_HELD = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, capsLock: false, numLock: false, isAlt: false }

function describeKey(event: KeyEventLike, isAlt: boolean): KittyKey {
  const { key, code, keyCode, ctrlKey, altKey, shiftKey, metaKey, isComposing } = event
  return {
    key, code, keyCode, ctrlKey, altKey, shiftKey, metaKey, isComposing, isAlt,
    isNumpad: event.location === NUMPAD,
    capsLock: event.getModifierState('CapsLock'),
    numLock: event.getModifierState('NumLock'),
  }
}

export function createKeyReports({ modes, layout }: KeyReportsOptions): KeyReports {
  /** With Alt it is the key itself that counts, also one that would begin an accent or go to an input method. */
  const pressedKey = (event: KeyEventLike, isAlt: boolean): KittyKey => {
    const key = describeKey(event, isAlt)
    if (!isAlt || key.isComposing || (isNamedKey(key.key) && key.key !== 'Dead')) return key
    return { ...key, keyCode: 0, key: withoutOption(layout, key) ?? key.key }
  }

  /** By place on the keyboard, because the letter can change while a key is down. */
  const held = new Map<string, KittyKey>()

  const release = (codes: readonly string[], now: Partial<KittyKey>): string => codes.map((code) => {
    const pressed = held.get(code)
    held.delete(code)
    if (pressed === undefined) return ''
    // Option that has made a letter is no modifier of it, now or then.
    const isLetterOfOption = pressed.altKey && !pressed.ctrlKey && !pressed.metaKey && pressed.isAlt !== true && !isModifierKey(pressed)
    return encodeKittyKey({ ...pressed, ...now, ...(isLetterOfOption ? { altKey: true, isAlt: false } : {}) }, 'release', modes(), layout) ?? ''
  }).join('')

  return {
    down(event, isAlt = false) {
      const key = pressedKey(event, isAlt)
      const data = encodeKittyKey(key, event.repeat ? 'repeat' : 'press', modes(), layout)
      if (data === null) return null
      // Whoever asks for releases only now has not heard of the presses before.
      if ((modes().keyboardFlags & KeyboardFlag.EventTypes) !== 0) held.set(event.code, key)
      return { data, isTyped: !isModifierKey(key) }
    },
    up(event, isAlt = false) {
      const { ctrlKey, altKey, shiftKey, metaKey, capsLock, numLock } = describeKey(event, isAlt)
      const swallowed = event.key === 'Meta' ? [...held].filter(([, key]) => !isModifierKey(key)).map(([code]) => code) : []
      return release([...swallowed, event.code], { ctrlKey, altKey, shiftKey, metaKey, capsLock, numLock, isAlt })
    },
    letGo: () => release([...held.keys()], NOTHING_HELD),
  }
}
