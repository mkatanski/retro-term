import type { Terminal } from '@xterm/headless'

/** What is used here of the inside of @xterm/headless 6.0.0. */
type Repeat = (params: { readonly params: readonly number[] }) => boolean
type Repeating =
  | 'scrollUp' | 'scrollDown' | 'insertLines' | 'deleteLines' | 'cursorForwardTab' | 'cursorBackwardTab'
  | 'repeatPrecedingCharacter'
interface Internals {
  readonly _inputHandler: Readonly<Record<Repeating, Repeat>>
}

type Screen = Pick<Terminal, 'cols' | 'rows'>

const rowsOf = ({ rows }: Screen): number => rows
const colsOf = ({ cols }: Screen): number => cols

/**
 * A repeated character brings its marks along, and a program may pile any number of them on one letter. So the screen
 * is the limit for everything written, marks included; the character stands in one of the two columns before the cursor.
 */
function repeatsOf({ cols, rows, buffer: { active } }: Terminal): number {
  const line = active.getLine(active.baseY + active.cursorY)
  const lengthAt = (col: number): number => line?.getCell(col)?.getChars().length ?? 0
  return Math.floor((cols * rows) / Math.max(1, lengthAt(active.cursorX - 1), lengthAt(active.cursorX - 2)))
}

/** The final character of each sequence with a count, and the count from which on nothing more changes. */
const REPEATING: readonly (readonly [final: string, method: Repeating, most: (terminal: Terminal) => number])[] = [
  ['S', 'scrollUp', rowsOf],
  ['T', 'scrollDown', rowsOf],
  ['L', 'insertLines', rowsOf],
  ['M', 'deleteLines', rowsOf],
  ['I', 'cursorForwardTab', colsOf],
  ['Z', 'cursorBackwardTab', colsOf],
  ['b', 'repeatPrecedingCharacter', repeatsOf],
]

/**
 * xterm runs these sequences as often as they ask, up to 2^31 times, though the screen looks the same after far fewer.
 * A few bytes in a file or a log could stop the terminal for minutes, so a count ends where the screen does (NFR-09).
 */
export function limitRepeats(terminal: Terminal): void {
  const { _core: { _inputHandler: handler } } = terminal as Terminal & { readonly _core: Internals }
  for (const [final, method, mostOf] of REPEATING) {
    terminal.parser.registerCsiHandler({ final }, ([count]) => {
      const most = mostOf(terminal)
      if (typeof count !== 'number' || Math.max(1, count) <= most) return false
      return most === 0 || handler[method]({ params: [most] })
    })
  }
}
