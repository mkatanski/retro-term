import type { IBufferCell } from '@xterm/headless'
import { linkNumber, type CellPosition, type TerminalSession } from '../terminal'
import { findAddress } from './find-address'
import { readAround, type PlacedCharacter, type ReadableTerminal } from './link-text'

/** Columns `[from, to)` of a row of the screen. */
export interface LinkPart {
  readonly row: number
  readonly from: number
  readonly to: number
}

export interface Link {
  readonly target: string
  /** The text may say something else, as with OSC 8, or not all of it can be read. */
  readonly isHidden: boolean
  /** What of it is on the screen, from top to bottom. */
  readonly parts: readonly LinkPart[]
}

export interface LinkedTerminal {
  readonly engine: ReadableTerminal
  readonly links: Pick<TerminalSession['links'], 'get'>
  readonly palette: TerminalSession['palette']
}

/** The link that a cell of the screen belongs to (LINK-01). */
export function findLink(terminal: LinkedTerminal, cell: CellPosition): Link | null {
  return findNumbered(terminal, cell) ?? findWritten(terminal, cell)
}

function findNumbered({ engine, links }: LinkedTerminal, { col, row }: CellPosition): Link | null {
  const { cols, rows, buffer: { active: buffer } } = engine
  let workCell: IBufferCell | undefined
  const numberAt = (index: number): number => {
    if (index < 0 || index >= rows * cols) return 0
    workCell = buffer.getLine(buffer.viewportY + Math.floor(index / cols))?.getCell(index % cols, workCell)
    return workCell === undefined ? 0 : linkNumber(workCell)
  }
  const pointed = row * cols + col
  const number = numberAt(pointed)
  const link = number === 0 ? null : links.get(number)
  if (link === null) return null

  let from = pointed
  let to = pointed + 1
  if (link.isNamed) {
    from = 0
    to = rows * cols
  } else {
    while (numberAt(from - 1) === number) from -= 1
    while (numberAt(to) === number) to += 1
  }
  const parts: LinkPart[] = []
  let begin: number | null = null
  for (let index = from; index <= to; index += 1) {
    const isPart = index < to && numberAt(index) === number
    // A part ends with its row.
    if (begin !== null && (!isPart || index % cols === 0)) {
      parts.push({ row: Math.floor(begin / cols), from: begin % cols, to: begin % cols + index - begin })
      begin = null
    }
    if (isPart) begin ??= index
  }
  return { target: link.target, isHidden: true, parts }
}

function findWritten({ engine, palette }: LinkedTerminal, { col, row }: CellPosition): Link | null {
  const { viewportY } = engine.buffer.active
  const { text, characters } = readAround(engine, viewportY + row, palette)
  const pointed = characters.find((character) => character.line === viewportY + row && col >= character.col && col < character.col + character.width)
  const address = pointed === undefined ? null : findAddress(text, pointed.at)
  if (address === null) return null
  const whole = characters.filter(({ at }) => at >= address.from && at < address.to)
  const own = whole.filter(({ line }) => line >= viewportY && line < viewportY + engine.rows)
  // Part of it may be so faint that the rest looks like all of it.
  const isHidden = whole.some(({ look }) => look !== whole[0]?.look)
  return { target: text.slice(address.from, address.to), isHidden, parts: rowsOf(own, viewportY) }
}

function rowsOf(characters: readonly PlacedCharacter[], viewportY: number): LinkPart[] {
  const parts = new Map<number, LinkPart>()
  for (const { line, col, width } of characters) {
    const row = line - viewportY
    parts.set(row, { row, from: parts.get(row)?.from ?? col, to: col + width })
  }
  return [...parts.values()]
}
