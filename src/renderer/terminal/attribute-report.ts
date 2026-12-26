import type { IBufferCell } from '@xterm/headless'
import { UNDERLINE_STYLES } from '../contracts/cell-grid'
import { underlineColorOf, underlineOf, type CellAttributes } from './cell-lines'

/** What a program writes with, as the inside of @xterm/headless 6.0.0 holds it. */
export type Attributes = CellAttributes & Pick<
  IBufferCell,
  | 'isBold' | 'isDim' | 'isItalic' | 'isBlink' | 'isInverse' | 'isInvisible' | 'isStrikethrough' | 'isOverline'
  | 'isFgDefault' | 'isFgRGB' | 'getFgColor' | 'isBgDefault' | 'isBgRGB' | 'getBgColor'
>

const HAS_EXTENDED = 0x10000000
const COLOR_MODE = 0x3000000
/** Of the 16 colours that have an SGR of their own. */
const ANSI_MODE = 0x1000000
const BRIGHT = 8

const rgbCode = (target: number, rgb: number): string => `${target}:2::${rgb >> 16}:${(rgb >> 8) & 0xff}:${rgb & 0xff}`
const paletteCode = (target: number, color: number): string => `${target}:5:${color}`
/** `first` is the SGR of the first of the 16 colours: 30 for text, 40 for what is behind it. */
const ansiCode = (first: number, color: number): string => String(color < BRIGHT ? first + color : first + 60 + color - BRIGHT)

function textCode(attributes: Attributes): string | null {
  if (attributes.isFgDefault()) return null
  const color = attributes.getFgColor()
  if (attributes.isFgRGB()) return rgbCode(38, color)
  return (attributes.fg & COLOR_MODE) === ANSI_MODE ? ansiCode(30, color) : paletteCode(38, color)
}

function backCode(attributes: Attributes): string | null {
  if (attributes.isBgDefault()) return null
  const color = attributes.getBgColor()
  if (attributes.isBgRGB()) return rgbCode(48, color)
  return (attributes.bg & COLOR_MODE) === ANSI_MODE ? ansiCode(40, color) : paletteCode(48, color)
}

function underlineCode(attributes: Attributes): string | null {
  const style = underlineOf(attributes)
  if (style === null) return null
  return style === 'straight' ? '4' : `4:${UNDERLINE_STYLES.indexOf(style) + 1}`
}

function lineColorCode({ fg, bg, extended }: Attributes): string | null {
  // Unlike a cell, what is written with has its colour even without a line.
  const color = underlineColorOf({ fg, bg: bg | HAS_EXTENDED, extended })
  if (color === null) return null
  return 'rgb' in color ? rgbCode(58, color.rgb) : paletteCode(58, color.palette)
}

/** The parameters of the SGR that sets all of this (TERM-12). */
export function sgrOf(attributes: Attributes): string {
  const codes = [
    '0',
    attributes.isBold() !== 0 && '1',
    attributes.isDim() !== 0 && '2',
    attributes.isItalic() !== 0 && '3',
    underlineCode(attributes),
    attributes.isBlink() !== 0 && '5',
    attributes.isInverse() !== 0 && '7',
    attributes.isInvisible() !== 0 && '8',
    attributes.isStrikethrough() !== 0 && '9',
    attributes.isOverline() !== 0 && '53',
    textCode(attributes),
    backCode(attributes),
    lineColorCode(attributes),
  ]
  return codes.filter((code) => typeof code === 'string').join(';')
}
