import type { TerminalSession } from '../terminal/terminal-session'
import { encodeKey } from './encode-key'
import { encodePaste } from './encode-paste'
import { cellToPoint, type ScreenGeometry } from './point-to-cell'

export interface KeyboardInputOptions {
  readonly textarea: HTMLTextAreaElement
  readonly session: TerminalSession
  readonly geometry: () => ScreenGeometry
  readonly onActivity: (kind: 'key') => void
  readonly onPaste: () => void
  /** The menu carries this key out. It hears only what the page leaves alone. */
  readonly isShortcut: (event: KeyboardEvent) => boolean
  /** Aborting it removes every listener. */
  readonly signal: AbortSignal
}

export interface AttachedKeyboard {
  /** Somebody else gets the keyboard. A composition ends: what was composed so far goes to the session that this is still attached to. */
  finish(): void
}

/**
 * Sends what is typed into the hidden textarea. Keys are encoded on keydown; dead keys, input methods, the emoji
 * picker and dictation only ever produce text in the textarea, which is taken from there.
 */
export function attachKeyboard(options: KeyboardInputOptions): AttachedKeyboard {
  const { textarea, session, signal } = options
  let composing = false

  const type = (data: string): void => {
    if (data === '') return
    // Sent first: whatever the app does about a key must not delay it (FX-09).
    session.input(data)
    options.onActivity('key')
  }

  const moveToCursor = (): void => {
    const { x, y } = cellToPoint(session.cursor, options.geometry())
    textarea.style.left = `${x}px`
    textarea.style.top = `${y}px`
  }

  textarea.addEventListener('keydown', (event) => {
    if (options.isShortcut(event)) return
    const data = encodeKey(event, session.modes)
    if (data === null) return
    event.preventDefault()
    type(data)
  }, { signal })

  textarea.addEventListener('input', (event) => {
    // A composition that began before this was attached belongs to somebody else.
    if (composing || (event instanceof InputEvent && event.isComposing)) return
    const text = textarea.value
    textarea.value = ''
    type(encodePaste(text, false))
  }, { signal })

  textarea.addEventListener('compositionstart', () => {
    composing = true
    // The candidate window of an input method opens where the textarea is.
    moveToCursor()
  }, { signal })

  textarea.addEventListener('compositionupdate', (event) => {
    if (composing) session.setPreedit(event.data)
  }, { signal })

  textarea.addEventListener('compositionend', (event) => {
    textarea.value = ''
    if (!composing) return
    composing = false
    session.setPreedit('')
    type(encodePaste(event.data, false))
  }, { signal })

  // The app pastes through its own bridge, where the text is bracketed and tests can replace the system clipboard.
  textarea.addEventListener('paste', (event) => {
    event.preventDefault()
    options.onPaste()
  }, { signal })

  textarea.addEventListener('focus', () => { session.setFocused(true) }, { signal })
  textarea.addEventListener('blur', () => { session.setFocused(false) }, { signal })
  const { ownerDocument } = textarea
  session.setFocused(ownerDocument.hasFocus() && ownerDocument.activeElement === textarea)

  return {
    finish() {
      // Losing the focus ends it as it does in every other text field.
      if (composing) textarea.blur()
      if (composing) session.setPreedit('')
      composing = false
      textarea.value = ''
      session.setFocused(false)
    },
  }
}
