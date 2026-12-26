import type { Terminal } from '@xterm/headless'
import { isJoined, widthOf } from './clusters'

/** What is used here of the inside of @xterm/headless 6.0.0. */
interface ScreenBuffer {
  readonly x: number
  readonly y: number
  readonly ybase: number
  readonly lines: { get(index: number): { insertCells(at: number, count: number, blank: object): void } | undefined }
  getNullCell(attributes: object): object
}
interface Internals {
  readonly _bufferService: { readonly buffer: ScreenBuffer }
  readonly _inputHandler: {
    readonly _curAttrData: object
    readonly _parser: { precedingJoinState: number }
    print(data: Uint32Array, start: number, end: number): void
  }
  readonly coreService: {
    readonly modes: { readonly insertMode: boolean }
    readonly decPrivateModes: { readonly wraparound: boolean }
  }
  readonly unicodeService: { charProperties(code: number, preceding: number): number }
}

/**
 * Two modes in which xterm tears signs of several characters apart (TEXT-10):
 * - Without line wrap a wide sign that does not fit is left out, but the characters after its first one go to the sign
 *   that stands before it.
 * - In insert mode a sign that gets wider writes over its neighbour instead of moving it on.
 */
export function repairPrint(terminal: Terminal): void {
  const { _core: core } = terminal as Terminal & { readonly _core: Internals }
  const { _bufferService: screen, _inputHandler: handler, coreService: { modes, decPrivateModes }, unicodeService: unicode } = core
  const parser = handler._parser
  const print = handler.print.bind(handler)
  let isLeftOut = false

  const makeRoom = (columns: number): void => {
    const { buffer } = screen
    buffer.lines.get(buffer.ybase + buffer.y)?.insertCells(buffer.x, columns, buffer.getNullCell(handler._curAttrData))
  }

  const printOne = (data: Uint32Array, at: number): void => {
    const before = parser.precedingJoinState
    const properties = unicode.charProperties(data[at] ?? 0, before)
    const joins = isJoined(properties)
    if (joins && isLeftOut && before !== 0) {
      parser.precedingJoinState = properties
      return
    }
    const more = widthOf(properties) - (joins ? widthOf(before) : 0)
    const fits = screen.buffer.x + more <= terminal.cols
    isLeftOut = !fits && !decPrivateModes.wraparound && widthOf(properties) === 2
    if (modes.insertMode && joins && fits && more > 0) makeRoom(more)
    print(data, at, at + 1)
  }

  handler.print = (data, start, end) => {
    if (decPrivateModes.wraparound && !modes.insertMode) print(data, start, end)
    else for (let at = start; at < end; at += 1) printOne(data, at)
  }
}
