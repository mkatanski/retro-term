import type { IBufferCell, IBufferLine } from '@xterm/headless'
import { MAX_LINK_LENGTH } from '@shared/links'
import { backColor, continuation, isPlaceholder, textColor, textContrast, type Palette, type TerminalEngine } from '../terminal'

/** What is read of a terminal. */
export interface ReadableTerminal extends Pick<TerminalEngine, 'cols' | 'rows'> {
  readonly buffer: { readonly active: Pick<TerminalEngine['buffer']['active'], 'getLine' | 'length' | 'viewportY'> }
}

/** One character of a line: where in the text it begins, and which cells show it. */
export interface PlacedCharacter {
  readonly at: number
  readonly line: number
  readonly col: number
  readonly width: number
  /** Differs where the text is drawn in another way, so that part of it may be harder to see. */
  readonly look: number
}

/** Text of a line and the cells it stands in. */
export interface LinkText {
  readonly text: string
  readonly characters: readonly PlacedCharacter[]
}

/** No letter of an address has more marks. */
const LONGEST_CHARACTER = 16

/**
 * The text of the line around a row of the buffer, however often it is wrapped, but only as much of it as one address
 * can cover: a program may print a line of a million characters (LINK-05).
 */
export function readAround({ buffer: { active: buffer }, cols }: ReadableTerminal, around: number, palette: Palette): LinkText {
  const reach = Math.ceil(MAX_LINK_LENGTH / cols) + 1
  let first = around
  let last = around
  while (first > 0 && around - first < reach && buffer.getLine(first)?.isWrapped === true) first -= 1
  while (last - around < reach && continuation(buffer, last) !== null) last += 1

  let text = ''
  const characters: PlacedCharacter[] = []
  for (let line = first; line <= last; line += 1) {
    const content = buffer.getLine(line)
    if (content === undefined) break
    const end = line < last && startsWide(continuation(buffer, line)) && content.getCell(cols - 1)?.getChars() === '' ? cols - 1 : cols
    for (let col = 0; col < end; col += 1) {
      const cell = content.getCell(col)
      const width = cell?.getWidth() ?? 1
      if (width === 0) continue
      const chars = cell === undefined || isUnseen(cell, palette) ? '' : cell.getChars()
      characters.push({ at: text.length, line, col, width, look: cell === undefined ? 0 : lookOf(cell, palette) })
      text += chars === '' || chars.length > LONGEST_CHARACTER ? ' ' : chars
    }
  }
  return { text, characters }
}

/** A wide character that did not fit leaves the last cell of the row before it empty. */
const startsWide = (line: IBufferLine | null): boolean => line?.getCell(0)?.getWidth() === 2

/** Text in no colour of its own; it can always be read. */
const PLAIN = 0x1000000
/** The glass gives no light where nothing is written. */
const DARK = 0

/** Written so that nobody sees it. An address must not go on in there, for it would lead elsewhere than it says (LINK-03). */
function isUnseen(cell: IBufferCell, palette: Palette): boolean {
  if (cell.isInvisible() !== 0 || isPlaceholder(cell)) return true
  const field = backColor(cell, palette)
  // On the bare glass a changed ANSI colour is made as light as it takes, even black. On a field of its own colour it stays hidden.
  if (field === null && textContrast(cell, palette) !== null) return false
  return textColor(cell, palette) === (field ?? DARK)
}

const CONTRASTS: readonly ReturnType<typeof textContrast>[] = [null, 'visible', 'readable']

/** The same number for all text that is drawn the same. It stays below 2 ** 52. */
const lookOf = (cell: IBufferCell, palette: Palette): number => {
  const colors = (textColor(cell, palette) ?? PLAIN) * 2 * PLAIN + (backColor(cell, palette) ?? DARK)
  return (colors * CONTRASTS.length + CONTRASTS.indexOf(textContrast(cell, palette))) * 2 + (cell.isDim() === 0 ? 0 : 1)
}
