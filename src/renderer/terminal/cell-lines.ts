import type { IBufferCell } from '@xterm/headless'
import { CellFlag, UNDERLINE_STYLES, underlineFlags, type UnderlineStyle } from '../contracts/cell-grid'
import { paletteColor, type Palette } from './palette'

/** What is used here of the inside of @xterm/headless 6.0.0. */
export interface CellAttributes {
  readonly fg: number
  readonly bg: number
  /** Belongs to the cell only with HAS_EXTENDED. */
  readonly extended: {
    /** As the program set it. `ext` and `underlineStyle` give every link a dashed line of xterm's own. */
    readonly _ext: number
  }
}

const UNDERLINE = 0x10000000
const HAS_EXTENDED = 0x10000000
const OVERLINE = 0x40000000

const STYLE_SHIFT = 26
const STYLE_MASK = 7
/** What a line of each number is; 0 for none, 1 for the first of UNDERLINE_STYLES. */
const STYLE_FLAGS = [0, ...UNDERLINE_STYLES.map(underlineFlags)]

const COLOR_MODE = 0x3000000
const RGB_MODE = 0x3000000
const RGB = 0xffffff
const PALETTE = 0xff

/** The kind of line below the text, null for none. */
export function underlineOf(cell: IBufferCell | CellAttributes): UnderlineStyle | null {
  const { fg, bg, extended } = cell as CellAttributes
  if ((fg & UNDERLINE) === 0) return null
  const style = (bg & HAS_EXTENDED) === 0 ? 1 : (extended._ext >> STYLE_SHIFT) & STYLE_MASK
  return UNDERLINE_STYLES[style - 1] ?? 'straight'
}

/** Its colour as SGR 58 gave it: a number of the palette or 0xRRGGBB; null for that of the text. */
export function underlineColorOf({ bg, extended: { _ext: ext } }: CellAttributes): { readonly palette: number } | { readonly rgb: number } | null {
  const mode = (bg & HAS_EXTENDED) === 0 ? 0 : ext & COLOR_MODE
  if (mode === 0) return null
  return mode === RGB_MODE ? { rgb: ext & RGB } : { palette: ext & PALETTE }
}

/** Flags of the lines above and below a cell. */
export function lineFlags(cell: IBufferCell): number {
  const { fg, bg, extended: { _ext: ext } } = cell as IBufferCell & CellAttributes
  const above = (bg & OVERLINE) === 0 ? 0 : CellFlag.Overline
  if ((fg & UNDERLINE) === 0) return above
  if ((bg & HAS_EXTENDED) === 0) return above | CellFlag.Underline
  const colored = (ext & COLOR_MODE) === 0 ? 0 : CellFlag.UnderlineColored
  return above | colored | (STYLE_FLAGS[(ext >> STYLE_SHIFT) & STYLE_MASK] ?? CellFlag.Underline)
}

/** The number of its colour in the palette, null for any other colour or no line. */
export function lineNumber(cell: IBufferCell): number | null {
  const attributes = cell as IBufferCell & CellAttributes
  const color = (attributes.fg & UNDERLINE) === 0 ? null : underlineColorOf(attributes)
  return color !== null && 'palette' in color ? color.palette : null
}

/** 0xRRGGBB of the line below a cell whose flags say that it has a colour. */
export function lineColor(cell: IBufferCell, palette: Palette): number {
  const color = underlineColorOf(cell as IBufferCell & CellAttributes)
  if (color === null) return 0
  return 'rgb' in color ? color.rgb : paletteColor(color.palette, palette)
}
