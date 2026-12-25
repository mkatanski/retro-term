import type { Terminal } from '@xterm/headless'

/** What is used here of the inside of @xterm/headless 6.0.0. */
interface ScreenBuffer {
  readonly lines: { readonly length: number, push(line: object): void }
  ybase: number
  ydisp: number
  getNullCell(): object
  getBlankLine(attributes: object): object
}

interface Internals {
  readonly _bufferService: { readonly buffers: { readonly normal: ScreenBuffer, readonly alt: ScreenBuffer } }
  readonly _inputHandler: {
    readonly _parser: { reset(): void }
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
 * Returns what has to run after every resize. Drop this once a release has the repairs.
 */
export function repairXterm(terminal: Terminal): () => void {
  const { _bufferService: { buffers }, _inputHandler: handler } = internals(terminal)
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
  return fillRows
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
