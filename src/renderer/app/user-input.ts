import { attachInput, type ScreenGeometry } from '../input'
import type { TerminalSession } from '../terminal'
import { createLatencyLog } from './latency-log'
import type { Page } from './page'

/** Whatever the user does may change the picture; the frame loop finds out whether it did. */
const USER_EVENTS = [
  'pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'wheel', 'keydown', 'keyup', 'input', 'compositionupdate', 'compositionend', 'focusin', 'focusout',
] as const
/** Events by which text can reach the shell. */
const TYPING_EVENTS = ['keydown', 'input', 'compositionend'] as const

export interface UserInputOptions {
  readonly window: Window
  readonly page: Page
  readonly session: TerminalSession
  readonly geometry: () => ScreenGeometry
  /** Text was sent to the shell. */
  readonly onTyped: () => void
  readonly onPaste: () => void
  /** Something happened that may be visible. */
  readonly onEvent: () => void
}

export interface UserInput {
  /** A drag may scroll on its own while the pointer rests. */
  readonly pointerIsDown: boolean
  /** Milliseconds from each key event to the PTY write. */
  readonly latency: readonly number[]
}

/** Keyboard, mouse and focus of the window. */
export function listenToUser({ window, page, session, geometry, onTyped, onPaste, onEvent }: UserInputOptions): UserInput {
  const { document, performance } = window
  const latency = createLatencyLog()
  let pointerIsDown = false

  const listen = (types: readonly string[], listener: (event: Event) => void): void => {
    for (const type of types) window.addEventListener(type, listener, { capture: true, passive: true })
  }
  // On the way down to the element, so that this runs before the text is sent.
  listen(TYPING_EVENTS, (event) => { latency.begin(event.timeStamp) })
  listen(USER_EVENTS, onEvent)
  listen(['pointerdown'], () => { pointerIsDown = true })
  listen(['pointerup', 'pointercancel'], () => { pointerIsDown = false })
  // The rim around the chassis and the corners of the glass belong to no control. A press there would take the
  // focus from the terminal, and typing would go nowhere.
  window.addEventListener('mousedown', (event) => {
    const bare: readonly (EventTarget | null)[] = [page.canvas, document.body, document.documentElement]
    if (!bare.includes(event.target)) return
    event.preventDefault()
    if (document.activeElement === document.body) page.focusInput()
  })
  window.addEventListener('focus', () => {
    if (document.activeElement === document.body) page.focusInput()
  })

  attachInput({
    textarea: page.input,
    surface: page.surface,
    session,
    geometry,
    onPaste,
    onActivity: (kind) => {
      if (kind === 'key') {
        latency.end(performance.now())
        onTyped()
      }
      onEvent()
    },
  })

  return {
    get pointerIsDown() {
      return pointerIsDown
    },
    latency: latency.values,
  }
}
