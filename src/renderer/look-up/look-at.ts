import { readAround, type LinkText, type ReadableTerminal } from '../links'
import type { CellPosition, TerminalSession } from '../terminal'
import { findNames } from './find-names'
import { findWord } from './find-word'

/** A word on the screen. One that wraps stands where the pointer is, in columns `[from, to)` of that row. */
export interface PlacedWord {
  readonly text: string
  readonly row: number
  readonly from: number
  readonly to: number
  /** All it takes, on this row and on others. */
  readonly cells: number
}

export interface LookedAt {
  readonly engine: ReadableTerminal
  readonly palette: TerminalSession['palette']
}

interface Pointed extends LinkText {
  /** The character of a cell. */
  readonly at: number
  readonly line: number
}

function read({ engine, palette }: LookedAt, { col, row }: CellPosition): Pointed | null {
  const line = engine.buffer.active.viewportY + row
  const around = readAround(engine, line, palette)
  const pointed = around.characters.find((character) => character.line === line && col >= character.col && col < character.col + character.width)
  return pointed === undefined ? null : { ...around, at: pointed.at, line }
}

/** What a cell of the screen may be part of as the name of a file, the longest first (APP-16). */
export function namesUnder(terminal: LookedAt, cell: CellPosition): readonly string[] {
  const pointed = read(terminal, cell)
  return pointed === null ? [] : findNames(pointed.text, pointed.at)
}

/** The word that a cell of the screen is part of (APP-16). */
export function wordUnder(terminal: LookedAt, cell: CellPosition): PlacedWord | null {
  const pointed = read(terminal, cell)
  if (pointed === null) return null
  const { text, characters, line } = pointed
  const range = findWord(text, pointed.at)
  if (range === null) return null
  const all = characters.filter((character) => character.at >= range.from && character.at < range.to)
  const here = all.filter((character) => character.line === line)
  const [first] = here
  const last = here.at(-1)
  if (first === undefined || last === undefined) return null
  return {
    text: text.slice(range.from, range.to), row: cell.row, from: first.col, to: last.col + last.width,
    cells: all.reduce((sum, { width }) => sum + width, 0),
  }
}
