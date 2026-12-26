import type { Terminal } from '@xterm/headless'
import { repairColors } from './color-repairs'
import { repairPrint } from './print-repairs'
import { repairRows } from './row-repairs'

/** What is used here of the inside of @xterm/headless 6.0.0. */
interface Lines {
  readonly length: number
  readonly maxLength: number
  readonly onInsertEmitter: { fire(event: { readonly amount: number }): void }
  readonly onTrimEmitter: { fire(amount: number): void }
  push(line: object): void
  set(index: number, line: object): void
}

interface ScreenBuffer {
  readonly lines: Lines
  _reflowSmaller(cols: number, rows: number): void
  ybase: number
  ydisp: number
  getNullCell(): object
  getBlankLine(attributes: object): object
}

interface Internals {
  readonly _bufferService: { readonly buffers: { readonly normal: ScreenBuffer, readonly alt: ScreenBuffer } }
  readonly _inputHandler: {
    readonly _parser: { precedingJoinState: number, reset(): void }
    parse(data: string | Uint8Array, promiseResult?: boolean): Promise<boolean> | undefined
    eraseInDisplay(params: { readonly params: readonly number[] }, keepProtected: boolean): boolean
  }
}

const ABOVE = 1
const ALL = 2

/**
 * Works around faults of xterm 6.0.0 after which a terminal would never parse anything again:
 * - https://github.com/xtermjs/xterm.js/issues/6196 (erasing above from the last cell),
 * - https://github.com/xtermjs/xterm.js/issues/6063 (rows without a line after a resize).
 * Any other exception while parsing costs the rest of that piece of output, not the terminal.
 *
 * What else is wrong, `repairRows` and `repairPrint` say for whole signs, and `repairColors` for colours.
 *
 * Returns what has to be called to resize it, which works around one more: see `reflowRight`. Drop this once a release
 * has the repairs.
 */
export function repairXterm(terminal: Terminal): (cols: number, rows: number) => void {
  const { _bufferService: { buffers }, _inputHandler: handler } = internals(terminal)
  repairRows(terminal)
  repairPrint(terminal)
  repairColors(terminal)
  const fillRows = (): void => {
    fill(buffers.normal, terminal.rows)
    fill(buffers.alt, terminal.rows)
  }

  const eraseAll = (keepProtected: boolean) => ([part]: readonly (number | number[])[]): boolean => {
    const { cursorX, cursorY } = terminal.buffer.active
    const atLastCell = cursorY === terminal.rows - 1 && cursorX >= terminal.cols - 1
    return part === ABOVE && atLastCell && handler.eraseInDisplay({ params: [ALL] }, keepProtected)
  }
  terminal.parser.registerCsiHandler({ final: 'J' }, eraseAll(false))
  terminal.parser.registerCsiHandler({ prefix: '?', final: 'J' }, eraseAll(true))

  const parse = handler.parse.bind(handler)
  handler.parse = (data, promiseResult) => {
    try {
      return parse(data, promiseResult)
    } catch (error) {
      console.error('The terminal could not parse a piece of output', error)
      handler._parser.reset()
      fillRows()
      return undefined
    }
  }
  return (cols, rows) => {
    // Another object after every reset of the terminal.
    const restore = reflowRight(buffers.normal)
    try {
      terminal.resize(cols, rows)
    } finally {
      restore()
    }
    fillRows()
    // The cursor may stand behind another character now, which must not get the rest of a sign (TEXT-10).
    handler._parser.precedingJoinState = 0
  }
}

/**
 * When long lines need more rows than a full scrollback has room for, xterm drops the oldest, but
 * - writes rows of a line that is dropped in part before the first place of its ring, which is the last one: the row
 *   with the prompt shows old text,
 * - moves markers up by the rows that it had to add in the dropped part, too, although it never moved them down for
 *   those: they point to other lines, or are gone.
 */
function reflowRight(buffer: ScreenBuffer): () => void {
  const { lines } = buffer
  const { onInsertEmitter, onTrimEmitter } = lines
  const reflow = buffer._reflowSmaller.bind(buffer)
  const own = { set: lines.set.bind(lines), inserted: onInsertEmitter.fire.bind(onInsertEmitter), trimmed: onTrimEmitter.fire.bind(onTrimEmitter) }

  buffer._reflowSmaller = (cols, rows) => {
    // Markers have been moved down by the rows that count here, and so they go up by what is too much of these.
    let count = lines.length
    lines.set = (index, line) => { if (index >= 0) own.set(index, line) }
    onInsertEmitter.fire = (event) => {
      count += event.amount
      own.inserted(event)
    }
    onTrimEmitter.fire = () => { own.trimmed(Math.max(0, count - lines.maxLength)) }
    try {
      reflow(cols, rows)
    } finally {
      // The methods of their classes show again.
      Reflect.deleteProperty(lines, 'set')
      Reflect.deleteProperty(onInsertEmitter, 'fire')
      Reflect.deleteProperty(onTrimEmitter, 'fire')
    }
  }
  return () => { Reflect.deleteProperty(buffer, '_reflowSmaller') }
}

/** Adds the missing lines below the screen, which stays as it is. A full buffer gives up its oldest line for each. */
function fill(buffer: ScreenBuffer, rows: number): void {
  const { lines } = buffer
  while (lines.length < buffer.ybase + rows) {
    const { length } = lines
    lines.push(buffer.getBlankLine(buffer.getNullCell()))
    if (lines.length > length) continue
    buffer.ybase -= 1
    buffer.ydisp = Math.max(0, buffer.ydisp - 1)
  }
}

function internals(terminal: Terminal): Internals {
  const { _core: core } = terminal as Terminal & { readonly _core: Internals }
  return core
}
