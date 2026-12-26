import type { OptionAsAlt } from '@shared/settings'
import type { TerminalSession } from '../terminal/terminal-session'
import { attachKeyboard } from './keyboard-input'
import { US_LAYOUT, type KeyboardLayout } from './keyboard-layout'
import type { ScreenGeometry } from './point-to-cell'
import { attachPointer, type AttachedPointer, type PointerLinks, type PointerReader } from './pointer-input'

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
  /** A key that somebody else has carried out already, instead of the shell. */
  readonly takesKey?: (event: KeyboardEvent) => boolean
  readonly links?: PointerLinks
  /** Reads the text with the mouse, in place of the terminal. */
  readonly reader?: () => PointerReader | null
  /** The menu under the pointer was asked for. */
  readonly onMenu?: (event: MouseEvent) => void
  /** The mouse has selected something in the terminal, and let go. */
  readonly onSelected?: () => void
  /** Only programs that use the kitty keyboard protocol need it. */
  readonly layout?: KeyboardLayout
  /** Which Option key is Alt (INPUT-21); by default none. */
  readonly optionAsAlt?: () => OptionAsAlt
}

const NO_LINKS: PointerLinks = { pressed: () => null, open: () => undefined }

export interface AttachedInput extends AttachedPointer {
  /** Text in composition still goes to this session. It ends by losing the focus, so whoever has the keyboard next must take it. */
  dispose(): void
}

/** Connects the DOM's keyboard and mouse events to a session. */
export function attachInput(options: AttachInputOptions): AttachedInput {
  const {
    textarea, surface, session, geometry, onActivity,
    onPaste = () => undefined, isShortcut = () => false, takesKey = () => false, links = NO_LINKS, reader = () => null, onMenu = () => undefined, onSelected = () => undefined, layout = US_LAYOUT, optionAsAlt = () => 'off',
  } = options
  const controller = new AbortController()
  const { signal } = controller
  const keyboard = attachKeyboard({ textarea, session, geometry, onActivity, onPaste, isShortcut, takesKey, layout, optionAsAlt, signal })
  const pointer = attachPointer({ surface, session, geometry, onActivity, links, reader, onMenu, onSelected, signal, focus: () => { textarea.focus({ preventScroll: true }) } })
  return {
    get isReporting() {
      return pointer.isReporting
    },
    dispose() {
      if (signal.aborted) return
      keyboard.finish()
      controller.abort()
    },
  }
}
