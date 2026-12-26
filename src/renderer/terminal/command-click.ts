import type { IBuffer, IBufferCell, IBufferLine } from '@xterm/headless'
import { contentSpan, continuation, logicalLineSpan, textColumns, type BufferPosition } from './buffer-text'
import type { MarkOptions } from './shell-marks'

/**
 * How a shell takes a click into the command that is being typed (INPUT-16, INPUT-18). `move`: with the widget of our
 * own integration of zsh. `keys`: with the arrows, `line` where they stay in one line. `report`: it gets the click, with
 * rows from the top of the screen or from the first one of its prompt.
 */
export type ClickWay =
  | { readonly kind: 'move' }
  | { readonly kind: 'keys'; readonly within: 'line' | 'all' }
  | { readonly kind: 'report'; readonly rows: 'screen' | 'prompt' }

const REPORTS = { 1: 'screen', 2: 'prompt' } as const

/** What the shell says of it with its mark; null when it takes none, or says nothing. */
export function clickWayOf(options: MarkOptions): ClickWay | null {
  const events = options.get('click_events')
  if (events === '1' || events === '2') return { kind: 'report', rows: REPORTS[events] }
  if (options.get('retro_term_move') === '1') return { kind: 'move' }
  const keys = options.get('cl')
  if (keys === 'm') return { kind: 'keys', within: 'all' }
  // The other two have ways of their own from line to line, of which nobody can be sure.
  return keys === 'line' || keys === 'v' || keys === 'w' ? { kind: 'keys', within: 'line' } : null
}

export interface CommandClick {
  readonly buffer: IBuffer
  readonly clicked: BufferPosition
  readonly cursor: BufferPosition
  /** Where the command begins. */
  readonly start: BufferPosition
}

/** An arrow key steps over them together with the character before. */
const NO_STEP = /[\p{Mn}\p{Me}\p{Cf}]/u

const isBefore = (one: BufferPosition, other: BufferPosition): boolean => one.line < other.line || (one.line === other.line && one.col < other.col)

/** How many characters the shell has to move its cursor, negative ones to the left; null when the click is not in the command. */
export function stepsTo({ buffer, clicked, cursor, start }: CommandClick, way: Exclude<ClickWay, { kind: 'report' }>): number | null {
  const isInLine = way.kind === 'keys' && way.within === 'line'
  const line = logicalLineSpan(buffer, cursor.line)
  // A list of what may follow pushes the line down, and with it the place where the command begins.
  const first = isInLine ? { line: line.startLine + start.line - logicalLineSpan(buffer, start.line).startLine, col: start.col } : start
  const lastLine = isInLine ? line.endLine : Math.max(cursor.line, contentSpan(buffer)?.endLine ?? 0)
  if (clicked.line < first.line || clicked.line > lastLine) return null

  const characterEnd = (row: number): number => {
    if (continuation(buffer, row) !== null) return textColumns(buffer, row)
    return Math.max(writtenColumns(buffer.getLine(row)), row === cursor.line ? cursor.col : 0)
  }
  // Not beyond it: at the end of the command an arrow to the right takes what the shell suggests (INPUT-17).
  const within = { line: clicked.line, col: Math.min(firstHalf(buffer, clicked), characterEnd(clicked.line)) }
  const target = isBefore(within, first) ? first : within
  const [from, to] = isBefore(target, cursor) ? [target, cursor] : [cursor, target]
  const count = way.kind === 'move' ? codePoints : arrowSteps
  let steps = 0
  for (let row = from.line; row <= to.line; row += 1) {
    const end = row === to.line ? to.col : characterEnd(row)
    for (let col = row === from.line ? from.col : 0; col < end; col += 1) steps += count(buffer.getLine(row)?.getCell(col))
    // A line that ends there has a character for it.
    if (row < to.line && continuation(buffer, row) === null) steps += 1
  }
  return isBefore(target, cursor) ? -steps : steps
}

/** Up to the last cell that anything was written to, be it a blank. */
function writtenColumns(row: IBufferLine | undefined): number {
  let cols = row?.length ?? 0
  while (cols > 0 && row?.getCell(cols - 1)?.getChars() === '' && row.getCell(cols - 1)?.getWidth() !== 0) cols -= 1
  return cols
}

const firstHalf = (buffer: IBuffer, { line, col }: BufferPosition): number =>
  buffer.getLine(line)?.getCell(col)?.getWidth() === 0 ? Math.max(0, col - 1) : col

/** As zsh counts them; the second half of a wide character has none. */
const codePoints = (cell: IBufferCell | undefined): number =>
  cell?.getWidth() === 0 ? 0 : Math.max(1, Array.from(cell?.getChars() ?? '').length)

const arrowSteps = (cell: IBufferCell | undefined): number =>
  cell?.getWidth() === 0 ? 0 : Math.max(1, Array.from(cell?.getChars() ?? '').filter((char) => !NO_STEP.test(char)).length)
