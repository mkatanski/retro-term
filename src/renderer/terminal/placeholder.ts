import type { IBufferCell, Terminal } from '@xterm/headless'
import { underlineColorOf, type CellAttributes } from './cell-lines'

/** Stands in the text where a part of a picture belongs (IMG-10). Never drawn, copied or read out as a character. */
export const PLACEHOLDER = '\u{10eeee}'
const PLACEHOLDER_CODE = 0x10eeee
const WITH_MARKS = /\u{10eeee}\p{M}*/gu

/** Text for people: a part of a picture is a blank, so that whatever stands beside the picture stays in its column. */
export const withoutPlaceholders = (text: string): string => (text.includes(PLACEHOLDER) ? text.replace(WITH_MARKS, ' ') : text)

/** What is used here of the inside of @xterm/headless 6.0.0. */
interface Attributes {
  readonly underlineColor: number
  readonly underlineStyle: number
  readonly urlId: number
  isEmpty(): boolean
}
interface Pen {
  readonly extended: Attributes
  updateExtended(): void
}
interface Handler {
  readonly _curAttrData: Pen
  _extractColor(params: object, from: number, pen: Pen): number
}
interface Internals {
  readonly _inputHandler: Handler
}

const COLOR_MODE = 0x3000000

/** Whether the cell shows a part of a picture. With its marks it still is one column wide. */
export function isPlaceholder(cell: IBufferCell): boolean {
  const code = cell.getCode()
  // Of several characters in a cell this is the last one, so nothing of that can be plain text.
  return code === PLACEHOLDER_CODE || (code > 0x7f && cell.getChars().startsWith(PLACEHOLDER))
}

/** The colour for underlines as the number that the program gave, of the palette or 0xRRGGBB; 0 for none. */
export function underlineNumber(cell: IBufferCell): number {
  const color = underlineColorOf(cell as IBufferCell & CellAttributes)
  if (color === null) return 0
  return 'rgb' in color ? color.rgb : color.palette
}

/**
 * xterm forgets the colour for underlines where nothing is underlined. For placeholders it is a number, so it has to
 * stay. The attributes of all terminals share a prototype, so this is done again for each and stays the same.
 */
export function keepUnderlineColors(terminal: Terminal): void {
  const { _core: { _inputHandler: handler } } = terminal as Terminal & { readonly _core: Internals }
  const attributes = Object.getPrototypeOf(handler._curAttrData.extended) as Attributes
  attributes.isEmpty = function isEmpty(this: Attributes) {
    return this.underlineStyle === 0 && this.urlId === 0 && (this.underlineColor & COLOR_MODE) === 0
  }
  const extractColor = handler._extractColor.bind(handler)
  handler._extractColor = (params, from, pen) => {
    const taken = extractColor(params, from, pen)
    pen.updateExtended()
    return taken
  }
}
