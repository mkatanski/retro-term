import type { IBufferCell, Terminal } from '@xterm/headless'

/** What is used here of the inside of @xterm/headless 6.0.0. The text of more than one character is kept beside the cells. */
interface Row {
  loadCell(index: number, into: object): object
  setCell(index: number, cell: object): void
  getWidth(index: number): number
  insertCells: (this: Row, at: number, count: number, blank: object) => void
  copyCellsFrom: (this: Row, source: Row, from: number, to: number, length: number, isBackwards: boolean) => void
}
interface Internals {
  readonly _bufferService: { readonly buffer: { readonly lines: { get(index: number): Row } } }
}

const repaired = new WeakSet<object>()

/** Moves cells as they are. */
function copyWith(work: IBufferCell): Row['copyCellsFrom'] {
  return function (source, from, to, length, isBackwards) {
    for (let step = 0; step < length; step += 1) {
      const offset = isBackwards ? length - 1 - step : step
      this.setCell(to + offset, source.loadCell(from + offset, work))
    }
  }
}

/**
 * - When xterm moves cells within a row or to another one, it moves the texts of signs and accented letters one after
 *   the other and writes over those that still have to be moved: rewrapped lines show some twice and others not at all.
 * - Cells put in between the halves of a wide sign leave its second half standing alone.
 */
export function repairRows(terminal: Terminal): void {
  const { _core: { _bufferService: { buffer: { lines } } } } = terminal as Terminal & { readonly _core: Internals }
  // All rows of all terminals share it.
  const prototype = Object.getPrototypeOf(lines.get(0)) as Row
  if (repaired.has(prototype)) return
  repaired.add(prototype)

  prototype.copyCellsFrom = copyWith(terminal.buffer.active.getNullCell())
  const insertCells = prototype.insertCells
  prototype.insertCells = function (at, count, blank) {
    if (at > 0 && this.getWidth(at - 1) === 2) this.setCell(at, blank)
    insertCells.call(this, at, count, blank)
  }
}
