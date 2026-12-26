import type { Terminal } from '@xterm/headless'

/** Units of a string. A kiss with two skin tones has 15; whoever piles more marks on a letter than this means harm. */
export const LONGEST_CLUSTER = 64

/** What is used here of the inside of @xterm/headless 6.0.0. */
interface Line {
  readonly _combined: Record<number, string>
  isCombined(index: number): number
  addCodepointToCell: (this: Line, index: number, codePoint: number, width: number) => void
}
interface Internals {
  readonly _bufferService: { readonly buffer: { readonly lines: { get(index: number): Line } } }
}

const limited = new WeakSet<object>()

/**
 * xterm adds every mark and every joined emoji to the text of the cell, however many come. A flood of them would grow
 * without end in one cell and be read with every frame, so what is beyond the longest real sign is dropped (NFR-09).
 */
export function limitClusters(terminal: Terminal): void {
  const { _core: { _bufferService: { buffer: { lines } } } } = terminal as Terminal & { readonly _core: Internals }
  // All lines of all terminals share it.
  const prototype = Object.getPrototypeOf(lines.get(0)) as Line
  if (limited.has(prototype)) return
  limited.add(prototype)

  const add = prototype.addCodepointToCell
  prototype.addCodepointToCell = function (index, codePoint, width) {
    const before = this.isCombined(index) === 0 ? '' : this._combined[index] ?? ''
    add.call(this, index, codePoint, width)
    if (before.length + (codePoint > 0xffff ? 2 : 1) > LONGEST_CLUSTER) this._combined[index] = before
  }
}
