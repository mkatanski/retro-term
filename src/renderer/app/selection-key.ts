import { latinKey } from '../input'
import type { Selection } from '../terminal'

const KEY_OF_INPUT_METHOD = 229

/** True when the key was meant for the selection. Then the shell must not hear of it. */
export type SelectionKey = (event: Pick<KeyboardEvent, 'key' | 'code' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'repeat' | 'isComposing' | 'keyCode'>) => boolean

export interface SelectionKeyOptions {
  /** The setting `selectionKeys`. */
  readonly isOn: () => boolean
  /** Of the terminal that has the keyboard. */
  readonly selection: () => Pick<Selection, 'isEmpty' | 'isFresh' | 'isInView' | 'take' | 'clear'>
  /** To the clipboard, and tells the user. */
  readonly copy: (text: string) => void
  /** Held a little too long, it would go on into the shell. */
  readonly dropKey: () => void
}

/**
 * `y` copies what the mouse has selected, once (SEL-06). It is the only key that is ever taken from the shell (KEYS-04),
 * so it takes a selection that somebody has just made, sees, and has not copied yet.
 */
export function createSelectionKey({ isOn, selection, copy, dropKey }: SelectionKeyOptions): SelectionKey {
  return (event) => {
    const { altKey, ctrlKey, metaKey, shiftKey, repeat, isComposing, keyCode } = event
    if (altKey || ctrlKey || metaKey || shiftKey || repeat || isComposing || keyCode === KEY_OF_INPUT_METHOD || latinKey(event) !== 'y' || !isOn()) return false
    const selected = selection()
    if (selected.isEmpty || !selected.isFresh || !selected.isInView) return false
    copy(selected.take())
    selected.clear()
    dropKey()
    return true
  }
}
