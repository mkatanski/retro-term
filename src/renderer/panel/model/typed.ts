import { rowOf } from '../catalog/rows'
import { out, type KeyInput, type Out } from './events'
import { setSlider } from './row-keys'
import type { PanelState } from './state'

type Typed = NonNullable<PanelState['typed']>

/** A value typed into a slider's reading: digits, Return sets, Esc cancels. */
export function typedKey(state: PanelState, typed: Typed, key: KeyInput, t: number): Out {
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(key.code)?.[1]
  if (digit !== undefined && !key.shiftKey) {
    return typed.text.length >= 3 ? out(state) : out({ ...state, typed: { ...typed, text: typed.text + digit } })
  }
  if (key.code === 'Backspace') return out({ ...state, typed: { ...typed, text: typed.text.slice(0, -1) } })
  if (key.code === 'Escape') return out({ ...state, typed: null })
  if (key.code !== 'Enter' && key.code !== 'NumpadEnter') return out(state)
  const row = rowOf(typed.row)
  const closed = { ...state, typed: null }
  return typed.text === '' || row?.kind !== 'slider' ? out(closed) : setSlider(closed, row, Number(typed.text), t)
}
