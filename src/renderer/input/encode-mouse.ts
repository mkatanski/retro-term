import type { MouseMode, TerminalModes } from '../terminal/modes'

export type MouseAction = 'press' | 'release' | 'move' | 'wheel-up' | 'wheel-down'

export interface MouseLike {
  readonly action: MouseAction
  /** 0 left, 1 middle, 2 right, as in the DOM; null while no button is held. */
  readonly button: 0 | 1 | 2 | null
  /** Zero-based cell. */
  readonly col: number
  readonly row: number
  readonly shiftKey: boolean
  readonly altKey: boolean
  readonly ctrlKey: boolean
}

const NO_BUTTON = 3
const MOTION = 32
const WHEEL_CODES = { 'wheel-up': 64, 'wheel-down': 65 } as const
/** The legacy encoding adds 32 to a one-based coordinate and has one byte for it. */
const LEGACY_LIMIT = 223

const isWheel = (action: MouseAction): action is keyof typeof WHEEL_CODES => action in WHEEL_CODES

function isReported({ action, button }: MouseLike, mode: MouseMode): boolean {
  switch (mode) {
    case 'none': return false
    case 'x10': return action === 'press'
    case 'normal': return action !== 'move'
    case 'button': return action !== 'move' || button !== null
    case 'any': return true
  }
}

function eventCode(event: MouseLike, { mouse, sgrMouse }: Pick<TerminalModes, 'mouse' | 'sgrMouse'>): number {
  const { action } = event
  const modifiers = mouse === 'x10' ? 0 : (event.shiftKey ? 4 : 0) + (event.altKey ? 8 : 0) + (event.ctrlKey ? 16 : 0)
  if (isWheel(action)) return WHEEL_CODES[action] + modifiers
  if (action === 'release' && !sgrMouse) return NO_BUTTON + modifiers
  return (event.button ?? NO_BUTTON) + (action === 'move' ? MOTION : 0) + modifiers
}

/**
 * The report for a mouse event, or null when the current mode does not want it.
 * A legacy report is a string of bytes (character codes up to 255), not text: the PTY must get it as latin1.
 */
export function encodeMouse(event: MouseLike, modes: Pick<TerminalModes, 'mouse' | 'sgrMouse'>): string | null {
  if (!isReported(event, modes.mouse)) return null
  const code = eventCode(event, modes)
  const col = event.col + 1
  const row = event.row + 1
  if (modes.sgrMouse) return `\x1b[<${code};${col};${row}${event.action === 'release' ? 'm' : 'M'}`
  if (col > LEGACY_LIMIT || row > LEGACY_LIMIT) return null
  return `\x1b[M${String.fromCharCode(code + 32, col + 32, row + 32)}`
}
