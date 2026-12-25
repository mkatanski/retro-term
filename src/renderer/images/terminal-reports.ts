import type { IDisposable, IParser } from '@xterm/headless'
import { MAX_SIDE } from './limits'
import type { ScreenSize } from './picture-frame'
import { COLOR_REGISTERS } from './sixel-colors'

export interface ReportOptions {
  readonly parser: IParser
  readonly screen: () => ScreenSize
  readonly dpr: () => number
  readonly reply: (data: string) => void
}

const CSI = '\x1b['
/** VT220 with sixel graphics (4), national character sets (9) and ANSI colours (22). */
const DEVICE_ATTRIBUTES = `${CSI}?62;4;9;22c`

const TEXT_AREA_PIXELS = 14
const CELL_PIXELS = 16

const XTSMGRAPHICS = { registers: 1, sixel: 2, read: 1, reset: 2, set: 3, readMaximum: 4, success: 0, badItem: 1, badAction: 2 } as const

type Parameters = readonly (number | number[])[]

/** The reply to `CSI what t`. Sizes are in device px, like the pictures. */
export function sizeReport(what: number, { cols, rows, cell }: ScreenSize): string {
  if (what === TEXT_AREA_PIXELS) return `${CSI}4;${Math.round(rows * cell.height)};${Math.round(cols * cell.width)}t`
  return what === CELL_PIXELS ? `${CSI}6;${Math.round(cell.height)};${Math.round(cell.width)}t` : `${CSI}8;${rows};${cols}t`
}

/** Tells programs that pictures work here, what sixels may be like and how large a cell is. */
export function answerPictureQueries({ parser, screen, dpr, reply }: ReportOptions): IDisposable[] {
  const reportGraphics = ([item, action]: Parameters): boolean => {
    const { registers, sixel, read, reset, set, readMaximum, success, badItem, badAction } = XTSMGRAPHICS
    if (item !== registers && item !== sixel) reply(`${CSI}?${typeof item === 'number' ? item : 0};${badItem}S`)
    else if (action !== read && action !== reset && action !== set && action !== readMaximum) reply(`${CSI}?${item};${badAction}S`)
    else {
      const { cols, rows, cell } = screen()
      const size = `${Math.min(MAX_SIDE, Math.round(cols * cell.width))};${Math.min(MAX_SIDE, Math.round(rows * cell.height))}`
      const largest = action === readMaximum ? `${MAX_SIDE};${MAX_SIDE}` : size
      reply(`${CSI}?${item};${success};${item === registers ? COLOR_REGISTERS : largest}S`)
    }
    return true
  }

  return [
    parser.registerCsiHandler({ final: 'c' }, ([request]) => {
      if (request !== undefined && request !== 0) return false
      reply(DEVICE_ATTRIBUTES)
      return true
    }),
    parser.registerCsiHandler({ prefix: '?', final: 'S' }, reportGraphics),
    parser.registerOscHandler(1337, (data) => {
      if (data !== 'ReportCellSize') return false
      const { cell } = screen()
      const scale = dpr()
      reply(`\x1b]1337;ReportCellSize=${(cell.height / scale).toFixed(2)};${(cell.width / scale).toFixed(2)};${scale.toFixed(1)}\x1b\\`)
      return true
    }),
  ]
}
