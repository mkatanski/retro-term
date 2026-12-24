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
}

export interface AttachedInput {
  dispose(): void
}

/** Connects the DOM's keyboard and mouse events to a session. */
export function attachInput(options: AttachInputOptions): AttachedInput {
  const { textarea, surface, session, geometry, onActivity, onPaste = () => undefined } = options
  const controller = new AbortController()
  const { signal } = controller
  attachKeyboard({ textarea, session, geometry, onActivity, onPaste, signal })
  attachPointer({ surface, session, geometry, onActivity, signal, focus: () => { textarea.focus({ preventScroll: true }) } })
  return { dispose: () => { controller.abort() } }
}
