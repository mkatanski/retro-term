import type { TerminalSession } from '../terminal/terminal-session'
import { attachKeyboard } from './keyboard-input'
import type { ScreenGeometry } from './point-to-cell'
import { attachPointer } from './pointer-input'

export interface AttachInputOptions {
  /** Takes the keyboard. It must be positioned (`position: fixed`), because it is moved to the cursor for input methods. */
  readonly textarea: HTMLTextAreaElement
  /** Transparent layer over the glass that takes the mouse. */
  readonly surface: HTMLElement
  readonly session: TerminalSession
  readonly geometry: () => ScreenGeometry
  /** A key was sent, or the screen was clicked or scrolled. */
  readonly onActivity: (kind: 'key' | 'pointer') => void
  /** A paste was asked for in the page itself instead of through the menu; nothing has been inserted. */
  readonly onPaste?: () => void
  /** A key that belongs to the menu and not to the session. */
  readonly isShortcut?: (event: KeyboardEvent) => boolean
}

export interface AttachedInput {
  /** Text in composition still goes to this session. It ends by losing the focus, so whoever has the keyboard next must take it. */
  dispose(): void
}

/** Connects the DOM's keyboard and mouse events to a session. */
export function attachInput(options: AttachInputOptions): AttachedInput {
  const { textarea, surface, session, geometry, onActivity, onPaste = () => undefined, isShortcut = () => false } = options
  const controller = new AbortController()
  const { signal } = controller
  const keyboard = attachKeyboard({ textarea, session, geometry, onActivity, onPaste, isShortcut, signal })
  attachPointer({ surface, session, geometry, onActivity, signal, focus: () => { textarea.focus({ preventScroll: true }) } })
  return {
    dispose() {
      if (signal.aborted) return
      keyboard.finish()
      controller.abort()
    },
  }
}
