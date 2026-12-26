import type { FieldState } from './draw-field'
import type { Direction } from './hunt'

/** The parts of index.html that the line is made of. Nothing of it is seen: the tube draws it. */
export interface FindElements {
  readonly line: HTMLElement
  readonly input: HTMLInputElement
  readonly count: HTMLElement
}

export interface FindFieldEvents {
  readonly onEdit: () => void
  readonly onStep: (direction: Direction) => void
  /** The current match is the one that was looked for. */
  readonly onAccept: () => void
  readonly onClose: () => void
}

/** The text field behind the line. The browser edits it, with dead keys, input methods and everything. */
export interface FindField {
  readonly state: FieldState
  readonly isFocused: boolean
  /** With this text, which the first letter replaces. */
  open(text: string): void
  close(): void
  readonly focus: () => void
  readonly selectAll: () => void
  readonly selectNothing: () => void
  /** The selected text, or ''. */
  readonly selected: string
  /** Over the selection, or at the caret. */
  readonly insert: (text: string) => void
  /** How many matches there are, in words. */
  say(count: string): void
  /** Where the caret is drawn: input methods open their window there. */
  moveTo(point: { readonly x: number; readonly y: number }): void
}

/** More than anybody types, and little enough to look for in every row. */
const LONGEST = 256
const KEY_OF_INPUT_METHOD = 229

export function createFindField({ line, input, count }: FindElements, { onEdit, onStep, onAccept, onClose }: FindFieldEvents): FindField {
  let isFocused = false
  let composed: FieldState['composed'] = null
  let place = ''
  input.maxLength = LONGEST

  input.addEventListener('focus', () => { isFocused = true })
  input.addEventListener('blur', () => { isFocused = false })
  input.addEventListener('input', onEdit)
  input.addEventListener('compositionstart', () => {
    const from = input.selectionStart ?? 0
    composed = [from, from]
  })
  input.addEventListener('compositionupdate', ({ data }) => {
    if (composed !== null) composed = [composed[0], composed[0] + data.length]
  })
  input.addEventListener('compositionend', () => {
    composed = null
    // The last change of the text came while it was still being composed.
    onEdit()
  })
  input.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === KEY_OF_INPUT_METHOD) return
    const { key, altKey, ctrlKey, metaKey, shiftKey } = event
    const isPlain = !altKey && !ctrlKey && !metaKey && !shiftKey
    if (key === 'ArrowUp' && isPlain) onStep(-1)
    else if (key === 'ArrowDown' && isPlain) onStep(1)
    else if (key === 'Enter') onAccept()
    else if (key === 'Escape') onClose()
    // There is nowhere to go from here.
    else if (key !== 'Tab') return
    event.preventDefault()
  })

  const selectAll = (): void => { input.select() }
  const focus = (): void => { input.focus({ preventScroll: true }) }

  return {
    get state() {
      const { value, selectionStart, selectionEnd } = input
      return { text: value, from: selectionStart ?? value.length, to: selectionEnd ?? value.length, composed }
    },
    get isFocused() {
      return isFocused
    },
    open(text) {
      line.hidden = false
      input.value = text
      focus()
      selectAll()
    },
    close() {
      line.hidden = true
      composed = null
      input.value = ''
      count.textContent = ''
    },
    focus,
    selectAll,
    selectNothing() {
      const { selectionEnd } = input
      input.setSelectionRange(selectionEnd, selectionEnd)
    },
    get selected() {
      const { value, selectionStart, selectionEnd } = input
      return value.slice(selectionStart ?? 0, selectionEnd ?? 0)
    },
    insert(text) {
      const { value, selectionStart, selectionEnd } = input
      const from = selectionStart ?? value.length
      const to = selectionEnd ?? value.length
      const room = LONGEST - (value.length - (to - from))
      input.setRangeText(text.replaceAll(/\p{Cc}/gu, ' ').slice(0, Math.max(0, room)), from, to, 'end')
      onEdit()
    },
    say(words) {
      if (count.textContent !== words) count.textContent = words
    },
    moveTo({ x, y }) {
      const next = `${Math.round(x)}px ${Math.round(y)}px`
      if (next === place) return
      place = next
      input.style.left = `${Math.round(x)}px`
      input.style.top = `${Math.round(y)}px`
    },
  }
}
