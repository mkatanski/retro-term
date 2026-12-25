import type { IBuffer, IBufferCell } from '@xterm/headless'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { isUnderlined } from './osc-links'
import { paletteColor } from './palette'

export type CellArrays = Pick<CellGrid, 'cols' | 'rows' | 'chars' | 'fg' | 'bg' | 'flags' | 'changedAt'>

/** A program may pile any number of marks on one letter; no real character is this long, and each has to be drawn. */
const LONGEST_CHARACTER = 64

export const BLANK_FLAGS = CellFlag.DefaultFg | CellFlag.DefaultBg

export const createCells = (cols: number, rows: number): CellArrays => createCellGrid(cols, rows)

/** 0xRRGGBB of the text and of what is behind it, null for the colour that the terminal chooses. */
export const textColor = (cell: IBufferCell): number | null => (cell.isFgDefault() ? null : cell.isFgRGB() ? cell.getFgColor() : paletteColor(cell.getFgColor()))
export const backColor = (cell: IBufferCell): number | null => (cell.isBgDefault() ? null : cell.isBgRGB() ? cell.getBgColor() : paletteColor(cell.getBgColor()))

function attributeFlags(cell: IBufferCell): number {
  return (cell.isBold() ? CellFlag.Bold : 0)
    | (cell.isDim() ? CellFlag.Dim : 0)
    | (cell.isItalic() ? CellFlag.Italic : 0)
    | (isUnderlined(cell) ? CellFlag.Underline : 0)
    | (cell.isStrikethrough() ? CellFlag.Strikethrough : 0)
    | (cell.isInverse() ? CellFlag.Inverse : 0)
    | (cell.isInvisible() ? CellFlag.Invisible : 0)
    | (cell.isBlink() ? CellFlag.Blink : 0)
}

export function writeBlank(target: CellArrays, index: number): void {
  target.chars[index] = ''
  target.fg[index] = 0
  target.bg[index] = 0
  target.flags[index] = BLANK_FLAGS
}

function writeCell(target: CellArrays, index: number, cell: IBufferCell): void {
  const width = cell.getWidth()
  const code = cell.getCode()
  target.chars[index] = code === 0 || code === 0x20 ? '' : cell.getChars().slice(0, LONGEST_CHARACTER)
  let flags: number = width === 2 ? CellFlag.Wide : width === 0 && code === 0 ? CellFlag.WideTail : 0
  if (cell.isAttributeDefault()) {
    target.fg[index] = 0
    target.bg[index] = 0
    target.flags[index] = flags | BLANK_FLAGS
    return
  }
  flags |= attributeFlags(cell)
  if (cell.isFgDefault()) flags |= CellFlag.DefaultFg
  if (cell.isBgDefault()) flags |= CellFlag.DefaultBg
  target.fg[index] = textColor(cell) ?? 0
  target.bg[index] = backColor(cell) ?? 0
  target.flags[index] = flags
}

/** Copies the visible part of the buffer. `cell` is overwritten; passing the same one saves an object per cell. */
export function readViewport(buffer: IBuffer, target: CellArrays, cell: IBufferCell): void {
  const { cols, rows } = target
  for (let row = 0; row < rows; row += 1) {
    const line = buffer.getLine(buffer.viewportY + row)
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col
      const loaded = line?.getCell(col, cell)
      if (loaded === undefined) writeBlank(target, index)
      else writeCell(target, index, loaded)
    }
  }
}
