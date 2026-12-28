import type { IBuffer, IBufferLine } from '@xterm/headless'
import { withoutPlaceholders } from './placeholder'

/** A run of text from one cell to another; lines count from the top of the scrollback, `endCol` is exclusive. */
export interface TextSpan {
  readonly startLine: number
  readonly startCol: number
  readonly endLine: number
  readonly endCol: number
}

export interface BufferPosition {
  readonly line: number
  readonly col: number
}

const WORD_SEPARATORS = new Set('()[]{}\'",;')

const textOf = (line: IBufferLine, from?: number, to?: number): string => withoutPlaceholders(line.translateToString(false, from, to))
const isBlank = (chars: string): boolean => chars.trim() === ''
const isWordPart = (chars: string): boolean => !isBlank(chars) && !WORD_SEPARATORS.has(chars)

/**
 * The next row when it goes on with the same line. xterm keeps its rows in a ring: once that is full, the row after the
 * last one is the first, and a loop over wrapped rows would never end.
 */
export function continuation(buffer: Pick<IBuffer, 'getLine' | 'length'>, line: number): IBufferLine | null {
  const next = line + 1 < buffer.length ? buffer.getLine(line + 1) : undefined
  return next?.isWrapped === true ? next : null
}

const isContinued = (buffer: IBuffer, line: number): boolean => continuation(buffer, line) !== null

/** Columns of a line that hold text. A wide character that did not fit leaves an unwritten cell before the wrap. */
export function textColumns(buffer: IBuffer, line: number): number {
  const cols = buffer.getLine(line)?.length ?? 0
  const gap = isContinued(buffer, line)
    && buffer.getLine(line)?.getCell(cols - 1)?.getChars() === ''
    && buffer.getLine(line + 1)?.getCell(0)?.getWidth() === 2
  return gap ? cols - 1 : cols
}

/** The character at a position, moved to the first half of a wide one. */
function characterAt(buffer: IBuffer, { line, col }: BufferPosition): BufferPosition & { chars: string; width: number } {
  const cell = buffer.getLine(line)?.getCell(col)
  if (cell?.getWidth() === 0 && col > 0) return characterAt(buffer, { line, col: col - 1 })
  return { line, col, chars: withoutPlaceholders(cell?.getChars() ?? ''), width: Math.max(1, cell?.getWidth() ?? 1) }
}

function previousPosition(buffer: IBuffer, { line, col }: BufferPosition): BufferPosition | null {
  if (col > 0) return { line, col: col - 1 }
  if (line === 0 || !isContinued(buffer, line - 1)) return null
  return { line: line - 1, col: textColumns(buffer, line - 1) - 1 }
}

function nextPosition(buffer: IBuffer, { line, col }: BufferPosition): BufferPosition | null {
  if (col < textColumns(buffer, line)) return { line, col }
  return isContinued(buffer, line) ? { line: line + 1, col: 0 } : null
}

export function characterSpan(buffer: IBuffer, position: BufferPosition): TextSpan {
  const { line, col, width } = characterAt(buffer, position)
  return { startLine: line, startCol: col, endLine: line, endCol: col + width }
}

/** The word around a position, across wraps; a blank or a separator stands for itself. */
export function wordSpan(buffer: IBuffer, position: BufferPosition): TextSpan {
  const clicked = characterAt(buffer, position)
  let first = clicked
  let last = clicked
  if (isWordPart(clicked.chars)) {
    for (let before = previousPosition(buffer, first); before !== null; before = previousPosition(buffer, first)) {
      const character = characterAt(buffer, before)
      if (!isWordPart(character.chars)) break
      first = character
    }
    for (let after = nextPosition(buffer, { ...last, col: last.col + last.width }); after !== null; after = nextPosition(buffer, { ...last, col: last.col + last.width })) {
      const character = characterAt(buffer, after)
      if (!isWordPart(character.chars)) break
      last = character
    }
  }
  return { startLine: first.line, startCol: first.col, endLine: last.line, endCol: last.col + last.width }
}

/** The whole line a program printed, however often it is wrapped. */
export function logicalLineSpan(buffer: IBuffer, line: number): TextSpan {
  let startLine = line
  let endLine = line
  while (startLine > 0 && isContinued(buffer, startLine - 1)) startLine -= 1
  while (isContinued(buffer, endLine)) endLine += 1
  return { startLine, startCol: 0, endLine, endCol: buffer.getLine(endLine)?.length ?? 0 }
}

/** Everything from the top of the scrollback to the last line with text on it, or null when there is none. */
export function contentSpan(buffer: IBuffer): TextSpan | null {
  for (let line = buffer.length - 1; line >= 0; line -= 1) {
    const content = buffer.getLine(line)
    if (content !== undefined && !isBlank(textOf(content))) {
      return { startLine: 0, startCol: 0, endLine: line, endCol: content.length }
    }
  }
  return null
}

const isBefore = (lineA: number, colA: number, lineB: number, colB: number): boolean => lineA < lineB || (lineA === lineB && colA < colB)

/** From the beginning of the first to the end of the last. */
export function joinSpans(a: TextSpan, b: TextSpan): TextSpan {
  const first = isBefore(b.startLine, b.startCol, a.startLine, a.startCol) ? b : a
  const last = isBefore(a.endLine, a.endCol, b.endLine, b.endCol) ? b : a
  return { startLine: first.startLine, startCol: first.startCol, endLine: last.endLine, endCol: last.endCol }
}

/** Columns of a line inside the span: `[from, to)`. */
export function spanColumns(span: TextSpan, line: number, cols: number): readonly [number, number] {
  if (line < span.startLine || line > span.endLine) return [0, 0]
  return [line === span.startLine ? span.startCol : 0, line === span.endLine ? span.endCol : cols]
}

/** The part of one line inside the span as it stands in the buffer, with a blank for each part of a picture and each mark. */
export function lineText(buffer: IBuffer, span: TextSpan, line: number): string {
  const content = buffer.getLine(line)
  if (content === undefined) return ''
  const [from, to] = spanColumns(span, line, content.length)
  return textOf(content, from, to)
}

/** Text as it should be copied: wrapped lines joined, blanks at the end of a line dropped. */
export function spanText(buffer: IBuffer, span: TextSpan): string {
  let text = ''
  for (let line = span.startLine; line <= span.endLine; line += 1) {
    const content = buffer.getLine(line)
    if (content === undefined) continue
    const [from, to] = spanColumns(span, line, content.length)
    if (line < span.endLine && isContinued(buffer, line)) {
      text += textOf(content, from, Math.min(to, textColumns(buffer, line)))
      continue
    }
    const part = textOf(content, from, to)
    text += isBlank(textOf(content, to)) ? part.replace(/ +$/, '') : part
    if (line < span.endLine) text += '\n'
  }
  return text
}
