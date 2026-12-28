import type { IBuffer, IBufferCell } from '@xterm/headless'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { lineColor, lineFlags, lineNumber } from './cell-lines'
import { DEFAULT_PALETTE, keptContrast, paletteColor, type KeptContrast, type Palette } from './palette'
import { isNoLetter } from './placeholder'
import type { MarkNotes } from './screen-marks'

export type CellArrays = Pick<CellGrid, 'cols' | 'rows' | 'chars' | 'fg' | 'bg' | 'underlineColor' | 'flags' | 'changedAt'>

/** A program may pile any number of marks on one letter; no real character is this long, and each has to be drawn. */
const LONGEST_CHARACTER = 64

export const BLANK_FLAGS = CellFlag.DefaultFg | CellFlag.DefaultBg

export const createCells = (cols: number, rows: number): CellArrays => createCellGrid(cols, rows)

/** 0xRRGGBB of the text and of what is behind it, null for the colour that the terminal chooses. */
export const textColor = (cell: IBufferCell, palette: Palette): number | null =>
  (cell.isFgDefault() ? null : cell.isFgRGB() ? cell.getFgColor() : paletteColor(cell.getFgColor(), palette))
export const backColor = (cell: IBufferCell, palette: Palette): number | null =>
  (cell.isBgDefault() ? null : cell.isBgRGB() ? cell.getBgColor() : paletteColor(cell.getBgColor(), palette))

/** The contrast that the text is drawn with at least, whatever its colour says: see keptContrast(). */
export const textContrast = (cell: IBufferCell, palette: Palette): KeptContrast | null =>
  (palette === DEFAULT_PALETTE || !cell.isFgPalette() ? null : keptContrast(cell.getFgColor(), palette))

const KEPT_FLAGS = { visible: CellFlag.OwnDarkFg, readable: CellFlag.OwnAnsiFg } as const

function keptFlag(cell: IBufferCell, palette: Palette): number {
  const kept = textContrast(cell, palette)
  return kept === null ? 0 : KEPT_FLAGS[kept]
}

function attributeFlags(cell: IBufferCell): number {
  return (cell.isBold() ? CellFlag.Bold : 0)
    | (cell.isDim() ? CellFlag.Dim : 0)
    | (cell.isItalic() ? CellFlag.Italic : 0)
    | lineFlags(cell)
    | (cell.isStrikethrough() ? CellFlag.Strikethrough : 0)
    | (cell.isInverse() ? CellFlag.Inverse : 0)
    | (cell.isInvisible() ? CellFlag.Invisible : 0)
    | (cell.isBlink() ? CellFlag.Blink : 0)
}

export function writeBlank(target: CellArrays, index: number): void {
  target.chars[index] = ''
  target.fg[index] = 0
  target.bg[index] = 0
  target.underlineColor[index] = 0
  target.flags[index] = BLANK_FLAGS
}

/** True when what is in the cell is no letter, see isNoLetter(). */
function writeCell(target: CellArrays, index: number, cell: IBufferCell, palette: Palette): boolean {
  const width = cell.getWidth()
  const code = cell.getCode()
  const isBlank = isNoLetter(cell)
  target.chars[index] = code === 0 || code === 0x20 || isBlank ? '' : cell.getChars().slice(0, LONGEST_CHARACTER)
  target.underlineColor[index] = 0
  let flags: number = width === 2 ? CellFlag.Wide : width === 0 && code === 0 ? CellFlag.WideTail : 0
  if (cell.isAttributeDefault()) {
    target.fg[index] = 0
    target.bg[index] = 0
    target.flags[index] = flags | BLANK_FLAGS
    return isBlank
  }
  // The colours of a part of a picture are numbers. Only what is behind it is meant to be seen, and behind a mark, too.
  if (!isBlank) flags |= attributeFlags(cell) | keptFlag(cell, palette)
  if (cell.isFgDefault()) flags |= CellFlag.DefaultFg
  if (cell.isBgDefault()) flags |= CellFlag.DefaultBg
  target.fg[index] = textColor(cell, palette) ?? 0
  target.bg[index] = backColor(cell, palette) ?? 0
  if ((flags & CellFlag.UnderlineColored) !== 0) target.underlineColor[index] = lineColor(cell, palette)
  target.flags[index] = flags
  return isBlank
}

/** Copies the visible part of the buffer, and notes the marks in it. `cell` is overwritten; passing the same one saves an object per cell. */
export function readViewport(buffer: IBuffer, target: CellArrays, cell: IBufferCell, palette: Palette, marks: MarkNotes): void {
  const { cols, rows } = target
  for (let row = 0; row < rows; row += 1) {
    const line = buffer.getLine(buffer.viewportY + row)
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col
      const loaded = line?.getCell(col, cell)
      if (loaded === undefined) writeBlank(target, index)
      else if (writeCell(target, index, loaded, palette)) marks.look(loaded, col, row)
    }
  }
}

/** How many cells of the visible part show one of the colours of the palette for which there is a 1. */
export function cellsInColors(buffer: IBuffer, { cols, rows }: Pick<CellArrays, 'cols' | 'rows'>, cell: IBufferCell, isAmong: Uint8Array): number {
  const has = (index: number | null): boolean => index !== null && isAmong[index] === 1
  /** A blank gives no light in the colour of its text, nor does a part of a picture or a mark. */
  const isDrawn = (loaded: IBufferCell): boolean => (loaded.getCode() > 0x20 || loaded.isInverse() !== 0 || loaded.isUnderline() !== 0) && !isNoLetter(loaded)
  let count = 0
  for (let row = 0; row < rows; row += 1) {
    const line = buffer.getLine(buffer.viewportY + row)
    for (let col = 0; col < cols; col += 1) {
      const loaded = line?.getCell(col, cell)
      if (loaded === undefined) continue
      const text = loaded.isFgPalette() && isDrawn(loaded) ? loaded.getFgColor() : null
      const field = loaded.isBgPalette() ? loaded.getBgColor() : null
      if (has(text) || has(field) || has(lineNumber(loaded))) count += 1
    }
  }
  return count
}
