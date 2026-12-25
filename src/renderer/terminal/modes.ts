/** Which mouse events the application asked for: DECSET 9, 1000, 1002, 1003. */
export type MouseMode = 'none' | 'x10' | 'normal' | 'button' | 'any'

/** What the running application asked of the terminal, as far as input has to know. */
export interface TerminalModes {
  readonly mouse: MouseMode
  /** SGR mouse encoding (1006); otherwise the legacy one. */
  readonly sgrMouse: boolean
  readonly bracketedPaste: boolean
  readonly applicationCursor: boolean
  readonly alternateScreen: boolean
  readonly focusEvents: boolean
  /** How keys are reported: a sum of KeyboardFlag, 0 for the way it always was. */
  readonly keyboardFlags: number
}

export const DEFAULT_MODES: TerminalModes = {
  mouse: 'none',
  sgrMouse: false,
  bracketedPaste: false,
  applicationCursor: false,
  alternateScreen: false,
  focusEvents: false,
  keyboardFlags: 0,
}
