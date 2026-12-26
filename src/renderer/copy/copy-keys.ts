import { latinKey } from '../input'
import type { Motion } from './motions'

export type CopyKey = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>

/** What a key of copy mode does. -1 is towards older text. */
export type CopyAction =
  | { readonly kind: 'move'; readonly motion: Motion; readonly isSelecting: boolean }
  | { readonly kind: 'page'; readonly pages: number }
  | { readonly kind: 'prompt' | 'match'; readonly direction: 1 | -1 }
  | { readonly kind: 'select'; readonly unit: 'character' | 'line' }
  | { readonly kind: 'swap' | 'copy' | 'copy-line' | 'find' | 'leave' }

const move = (motion: Motion): CopyAction => ({ kind: 'move', motion, isSelecting: false })

/** As typed: capital letters are other keys. */
const LETTERS: Readonly<Record<string, CopyAction>> = {
  h: move('left'), j: move('down'), k: move('up'), l: move('right'),
  w: move('word'), b: move('word-back'), e: move('word-end'),
  0: move('line-start'), '^': move('line-text'), $: move('line-end'),
  g: move('top'), G: move('bottom'),
  '[': { kind: 'prompt', direction: -1 }, ']': { kind: 'prompt', direction: 1 },
  n: { kind: 'match', direction: -1 }, N: { kind: 'match', direction: 1 },
  v: { kind: 'select', unit: 'character' }, V: { kind: 'select', unit: 'line' },
  o: { kind: 'swap' }, y: { kind: 'copy' }, Y: { kind: 'copy-line' }, '/': { kind: 'find' }, q: { kind: 'leave' },
}
const WITH_CONTROL: Readonly<Record<string, CopyAction>> = { u: { kind: 'page', pages: -0.5 }, d: { kind: 'page', pages: 0.5 } }
const NAMED: Readonly<Record<string, CopyAction>> = { PageUp: { kind: 'page', pages: -1 }, PageDown: { kind: 'page', pages: 1 }, Escape: { kind: 'leave' } }

function arrowMotion({ key, altKey, metaKey }: CopyKey): Motion | null {
  switch (key) {
    case 'ArrowLeft': return metaKey ? 'line-start' : altKey ? 'word-back' : 'left'
    case 'ArrowRight': return metaKey ? 'line-end' : altKey ? 'word-end' : 'right'
    // With Cmd they are the menu's: from prompt to prompt.
    case 'ArrowUp': return metaKey ? null : 'up'
    case 'ArrowDown': return metaKey ? null : 'down'
    default: return null
  }
}

/** Null when the key means nothing in copy mode; the menu may know it. */
export function copyActionOf(event: CopyKey): CopyAction | null {
  const { key, ctrlKey, shiftKey, metaKey } = event
  const motion = arrowMotion(event)
  if (motion !== null) return ctrlKey ? null : { kind: 'move', motion, isSelecting: shiftKey }
  if (metaKey) return null
  const letter = latinKey(event)
  if (ctrlKey) return WITH_CONTROL[letter] ?? null
  if (key === 'Enter') return { kind: 'match', direction: shiftKey ? 1 : -1 }
  return NAMED[key] ?? LETTERS[letter] ?? null
}
