import { acceleratorOf, acceleratorProblem } from '@shared/accelerator'
import { FIND_LENGTH } from '../catalog/search'
import { findResults, focusedRow } from '../layout'
import { out, type KeyInput, type Out } from './events'
import { showRow } from './focus'
import { isModifierKey } from './recorder'
import type { FindState, PanelState } from './state'

export const openFind = (state: PanelState): PanelState => seek({ ...state, typed: null, hover: null, scroll: null, message: null }, { text: '', looked: null, focus: null })

/** The focus stays on its row while the new text lists it, and goes to the first one otherwise. */
function seek(state: PanelState, find: FindState): PanelState {
  const next = { ...state, find: { ...find, focus: null }, scroll: null }
  const ids = findResults(next).map((row) => row.id)
  const focus = find.focus !== null && ids.includes(find.focus) ? find.focus : ids[0] ?? null
  return { ...next, find: { ...find, focus } }
}

/** A character somebody types, as opposed to a key that does something. */
const typedChar = ({ key, metaKey, ctrlKey }: KeyInput): string | null => (key.length === 1 && !metaKey && !ctrlKey ? key : null)

/**
 * Keys the find line takes for itself; null leaves the key to the focused row. Every typed character goes to the
 * line, so letters and digits do not act while it is open.
 */
export function findKey(state: PanelState, find: FindState, key: KeyInput, t: number): Out | null {
  if (isModifierKey(key)) return out(state)
  const pressed = acceleratorOf(key)
  // A shortcut is looked up instead of carried out.
  if (pressed !== null && (key.metaKey || key.ctrlKey || acceleratorProblem(pressed) === null)) {
    return key.repeat ? out(state) : out(seek(state, { ...find, text: '', looked: pressed }))
  }
  const char = typedChar(key)
  if (char !== null) {
    const text = find.looked === null ? find.text : ''
    return out(seek(state, { ...find, looked: null, text: (text + char.toUpperCase()).slice(0, FIND_LENGTH) }))
  }
  switch (key.code) {
    case 'Backspace': return out(seek(state, { ...find, looked: null, text: find.looked === null ? find.text.slice(0, -1) : '' }))
    case 'Escape': return out({ ...state, find: null, scroll: null })
    case 'Tab': {
      const row = focusedRow(state)
      return out(row === null ? state : showRow(state, row.id, t))
    }
    case 'Delete': return out(state)
    default: return null
  }
}
