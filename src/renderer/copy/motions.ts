import { characterSpan, contentSpan, continuation, isNoLetter, logicalLineSpan, textColumns, wordSpan, type TerminalEngine } from '../terminal'

type Buffer = TerminalEngine['buffer']['active']

/** A cell of the text; lines count from the top of the buffer. A wide character is meant by its first half. */
export interface Place {
  readonly line: number
  readonly col: number
}

/** Where the cursor of copy mode can go by itself (SEL-02). */
export type Motion =
  | 'left' | 'right' | 'up' | 'down' | 'word' | 'word-back' | 'word-end' | 'line-start' | 'line-text' | 'line-end' | 'top' | 'bottom'

/** A part of a picture has no ink either, nor has the mark of a program. */
function isBlankAt(buffer: Buffer, { line, col }: Place): boolean {
  const cell = buffer.getLine(line)?.getCell(col)
  return cell === undefined || isNoLetter(cell) || cell.getChars().trim() === ''
}

/** The first half of the character at a place. */
export function characterAt(buffer: Buffer, place: Place): Place {
  const { startLine, startCol } = characterSpan(buffer, place)
  return { line: startLine, col: startCol }
}

/** The last character with ink in a row; null for an empty row. */
function rowEnd(buffer: Buffer, line: number): Place | null {
  const row = buffer.getLine(line)
  if (row === undefined || row.translateToString(true) === '') return null
  for (let col = row.length - 1; col >= 0; col -= 1) {
    if (!isBlankAt(buffer, { line, col })) return characterAt(buffer, { line, col })
  }
  return null
}

/** The last line there is something on, be it the cursor. */
export const lastLine = (buffer: Buffer): number => Math.max(contentSpan(buffer)?.endLine ?? 0, buffer.baseY + buffer.cursorY)

const isSame = (one: Place, other: Place): boolean => one.line === other.line && one.col === other.col

/** The column behind the text of a row. */
function textEnd(buffer: Buffer, line: number): number {
  if (continuation(buffer, line) !== null) return textColumns(buffer, line)
  const last = rowEnd(buffer, line)
  return last === null ? 0 : characterSpan(buffer, last).endCol
}

/** The next character. Behind the text of a line comes the next line; null at the end of the line `last`. */
function after(buffer: Buffer, place: Place, last: number): Place | null {
  const { endCol } = characterSpan(buffer, place)
  if (endCol < textEnd(buffer, place.line)) return { line: place.line, col: endCol }
  return place.line < last ? { line: place.line + 1, col: 0 } : null
}

/** The character before. In front of a line stands the end of the one above; null at the beginning of everything. */
function before(buffer: Buffer, { line, col }: Place): Place | null {
  if (col > 0) return characterAt(buffer, { line, col: col - 1 })
  return line === 0 ? null : rowEnd(buffer, line - 1) ?? { line: line - 1, col: 0 }
}

/** The first place with ink from here on, this one included, down to the end of the line `last`; null when there is none. */
function inkAfter(buffer: Buffer, from: Place | null, last: number): Place | null {
  let place = from
  while (place !== null && isBlankAt(buffer, place)) place = after(buffer, place, last)
  return place
}

/** The same towards the beginning. */
function inkBefore(buffer: Buffer, from: Place | null): Place | null {
  let place = from
  while (place !== null && isBlankAt(buffer, place)) place = before(buffer, place)
  return place
}

const wordStart = (buffer: Buffer, place: Place): Place => {
  const { startLine, startCol } = wordSpan(buffer, place)
  return { line: startLine, col: startCol }
}
const wordEnd = (buffer: Buffer, place: Place): Place => {
  const { endLine, endCol } = wordSpan(buffer, place)
  return characterAt(buffer, { line: endLine, col: endCol - 1 })
}

function textOfLine(buffer: Buffer, line: number, edge: 'first' | 'last'): Place {
  const { startLine, endLine } = logicalLineSpan(buffer, line)
  const start = { line: startLine, col: 0 }
  if (edge === 'last') {
    for (let row = endLine; row >= startLine; row -= 1) {
      const end = rowEnd(buffer, row)
      if (end !== null) return end
    }
    return start
  }
  return inkAfter(buffer, start, endLine) ?? start
}

/** The end of the text when there is nothing in that direction any more. */
const lastPlace = (buffer: Buffer, from: Place): Place => {
  const end = textOfLine(buffer, lastLine(buffer), 'last')
  return end.line < from.line || (end.line === from.line && end.col < from.col) ? from : end
}

/** Where a motion ends. `wanted` is the column that up and down come back to over shorter lines. */
export function moved(buffer: Buffer, from: Place, motion: Motion, wanted: number): Place {
  switch (motion) {
    case 'left': return before(buffer, from) ?? from
    case 'right': return after(buffer, from, lastLine(buffer)) ?? from
    case 'up': return characterAt(buffer, { line: Math.max(0, from.line - 1), col: from.line === 0 ? from.col : wanted })
    case 'down': return characterAt(buffer, { line: Math.min(Math.max(from.line, lastLine(buffer)), from.line + 1), col: wanted })
    case 'word': {
      const last = lastLine(buffer)
      return inkAfter(buffer, isBlankAt(buffer, from) ? from : after(buffer, wordEnd(buffer, from), last), last) ?? lastPlace(buffer, from)
    }
    case 'word-end': {
      const last = lastLine(buffer)
      const next = inkAfter(buffer, after(buffer, from, last), last)
      return next === null ? lastPlace(buffer, from) : wordEnd(buffer, next)
    }
    case 'word-back': {
      const start = isBlankAt(buffer, from) ? from : wordStart(buffer, from)
      if (!isSame(start, from)) return start
      const ink = inkBefore(buffer, before(buffer, from))
      return ink === null ? { line: 0, col: 0 } : wordStart(buffer, ink)
    }
    case 'line-start': return { line: logicalLineSpan(buffer, from.line).startLine, col: 0 }
    case 'line-text': return textOfLine(buffer, from.line, 'first')
    case 'line-end': return textOfLine(buffer, from.line, 'last')
    case 'top': return { line: 0, col: 0 }
    case 'bottom': return { line: lastLine(buffer), col: 0 }
  }
}

const behind = (buffer: Buffer, place: Place): Place => ({ line: place.line, col: characterSpan(buffer, place).endCol })

/** The end of the text of a row, or of everything when there is no such row. */
const rowEdge = (buffer: Buffer, line: number): Place => {
  const row = Math.min(line, lastLine(buffer))
  return { line: row, col: textEnd(buffer, row) }
}

/** In a row near a column, but never inside a character nor beyond the text. */
const edgeNear = (buffer: Buffer, line: number, col: number): Place => {
  const end = textEnd(buffer, line)
  return col < end ? characterAt(buffer, { line, col }) : { line, col: end }
}

/**
 * The same for the caret of a text field, which stands between two characters: `edge` is the column behind it, and may
 * be the one after the text. This is how Shift with an arrow selects (SEL-03).
 */
export function edgeMoved(buffer: Buffer, edge: Place, motion: Motion, wanted: number): Place {
  const { line, col } = edge
  const isBehindText = col >= textEnd(buffer, line)
  switch (motion) {
    case 'left': {
      if (col > 0) return characterAt(buffer, { line, col: Math.max(0, Math.min(col, textEnd(buffer, line)) - 1) })
      if (line === 0) return edge
      const end = textEnd(buffer, line - 1)
      return continuation(buffer, line - 1) === null ? { line: line - 1, col: end } : characterAt(buffer, { line: line - 1, col: end - 1 })
    }
    case 'right': {
      if (!isBehindText) return behind(buffer, edge)
      if (line >= lastLine(buffer)) return edge
      const next = { line: line + 1, col: 0 }
      return continuation(buffer, line) === null ? next : behind(buffer, next)
    }
    case 'up': return line === 0 ? { line: 0, col: 0 } : edgeNear(buffer, line - 1, wanted)
    case 'down': return line >= lastLine(buffer) ? rowEdge(buffer, line) : edgeNear(buffer, line + 1, wanted)
    case 'word':
    case 'word-end': {
      const last = lastLine(buffer)
      const next = isBehindText ? (line < last ? { line: line + 1, col: 0 } : null) : edge
      const ink = inkAfter(buffer, next, last)
      return ink === null ? rowEdge(buffer, last) : behind(buffer, wordEnd(buffer, ink))
    }
    case 'line-end': return rowEdge(buffer, logicalLineSpan(buffer, line).endLine)
    case 'bottom': return rowEdge(buffer, lastLine(buffer))
    case 'word-back':
    case 'line-start':
    case 'line-text':
    case 'top': return moved(buffer, edge, motion, wanted)
  }
}
