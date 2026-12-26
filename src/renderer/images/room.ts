import type { IBufferCell, IDisposable } from '@xterm/headless'
import { UNDERLINE_STYLES } from '../contracts/cell-grid'
import { underlineOf, type TerminalEngine } from '../terminal'
import { TAGGED_CELL, tagText } from './row-tags'
import type { StreamMarks } from './stream-marks'

/**
 * Where the cursor goes: behind the picture on its last row, under its left edge on that row, nowhere, or nowhere with
 * the picture in the top left corner of the screen (sixel display mode).
 */
export type CursorRule = 'right' | 'left' | 'stay' | 'home'

export interface RoomRequest {
  /** Goes into the tags, to tell pictures apart. */
  readonly picture: number
  readonly cols: number
  readonly rows: number
  readonly cursor: CursorRule
  /** False for pictures behind the text: no cell is touched. */
  readonly tagged: boolean
  /** Asked at the cursor, when only `cols` columns are left there: how many of the rows the picture still needs. */
  readonly keepRows: (cols: number) => number
  readonly done: (spot: RoomSpot) => void
}

/** The cells a picture got. */
export interface RoomSpot {
  /** Counted from the top of the scrollback. */
  readonly line: number
  readonly col: number
  readonly rows: number
  readonly cols: number
  /** The tag of the first row carries this number, the next ones follow. */
  readonly firstRow: number
}

interface Position {
  readonly x: number
  readonly y: number
}

interface Work {
  readonly request: RoomRequest
  readonly start: Position
  readonly cols: number
  /** Rows given back: this many line feeds are left out. */
  skipped: number
  readonly firstRow: number
  /** Rows of the picture that lie on the screen, known once the cursor went to the bottom of it. */
  reach: number | null
  /** Row just tagged, on the way up. */
  row: number
}

/** What even a blank shows, and what tags are made of: the picture must not get it, and the text behind it must. */
interface Line {
  /** The SGR; of several kinds the one with its number. */
  readonly on: string
  readonly off: number
  readonly isOn: (cell: IBufferCell) => boolean
}

const LINES: readonly Line[] = [
  // Its colour stays all the while: that is no line yet.
  ...UNDERLINE_STYLES.map((style, index): Line => ({ on: `4:${index + 1}`, off: 24, isOn: (cell) => underlineOf(cell) === style })),
  { on: '7', off: 27, isOn: (cell) => cell.isInverse() !== 0 },
  { on: '8', off: 28, isOn: (cell) => cell.isInvisible() !== 0 },
  { on: '9', off: 29, isOn: (cell) => cell.isStrikethrough() !== 0 },
  { on: '53', off: 55, isOn: (cell) => cell.isOverline() !== 0 },
]

const ESC = '\x1b'
const CSI = `${ESC}[`
const LINE_FEED = `${ESC}D`
const UP = `${CSI}A`
const DOWN = `${CSI}B`
const RIGHT = `${CSI}C`
const LEFT = `${CSI}D`
/** One column to the right in other words. Only let through where it keeps the cursor from waiting behind the last column. */
const SETTLE = `${CSI}a`
const WRAP_MODE = 7
const LINES_OFF = [...new Set(LINES.map(({ off }) => `${CSI}${off}m`))].join('')
/** Every line, though few may be needed. Nothing else in the text for the room is written with two numbers. */
const LINES_ON = LINES.map(({ on, off }) => `${CSI}${off};${on}m`).join('')

/**
 * Makes room for a picture with ordinary cursor movements, which work with every state a program may have left the
 * terminal in. Where the cursor is, only the terminal knows, and only when it gets there: until then the text contains
 * more steps than may be needed, one by one, and the superfluous ones are caught on their way into the terminal.
 */
export class RoomMaker {
  private readonly engine: TerminalEngine
  private readonly marks: StreamMarks
  private readonly handlers: IDisposable[]
  private readonly cell: IBufferCell
  private work: Work | null = null
  /** Only there while room is made: programs change colours all the time. */
  private lineHandler: IDisposable | null = null
  /** On the way back to this position after drawing in the corner. */
  private returning: Position | null = null
  private wraps = true

  constructor(engine: TerminalEngine, marks: StreamMarks) {
    this.engine = engine
    this.marks = marks
    const { parser } = engine
    this.cell = engine.buffer.active.getNullCell()
    const forgetModes = (): false => {
      this.wraps = true
      return false
    }
    this.handlers = [
      parser.registerCsiHandler({ final: 'A' }, () => this.skipsUp()),
      parser.registerCsiHandler({ final: 'B' }, () => this.returning !== null && this.cursor.y >= this.returning.y),
      parser.registerCsiHandler({ final: 'C' }, () => this.returning !== null && this.cursor.x >= this.returning.x),
      parser.registerCsiHandler({ final: 'D' }, () => this.work !== null && this.cursor.x <= this.work.start.x),
      parser.registerCsiHandler({ final: 'a' }, () => this.work !== null && this.engine.buffer.active.cursorX < this.engine.cols),
      parser.registerEscHandler({ final: 'D' }, () => this.skipsLineFeed()),
      parser.registerCsiHandler({ prefix: '?', final: 'h' }, (modes) => this.setWrap(modes, true)),
      parser.registerCsiHandler({ prefix: '?', final: 'l' }, (modes) => this.setWrap(modes, false)),
      parser.registerCsiHandler({ intermediates: '!', final: 'p' }, forgetModes),
      parser.registerEscHandler({ final: 'c' }, forgetModes),
    ]
  }

  /** Text for the terminal that makes room at the cursor. */
  make(request: RoomRequest): string {
    const { cursor } = request
    const wanted = { ...request, cols: Math.min(request.cols, this.engine.cols) }
    if (cursor === 'right' || cursor === 'left') return this.downwards(wanted)
    const rows = Math.min(request.rows, this.engine.rows)
    if (cursor === 'stay') return this.upwards({ ...wanted, rows })
    let origin: Position = { x: 0, y: 0 }
    const { marks } = this
    return marks.mark(() => { origin = this.cursor })
      + `${CSI}H`
      + this.upwards({ ...wanted, rows })
      + marks.mark(() => { this.returning = origin })
      + DOWN.repeat(this.engine.rows - 1) + RIGHT.repeat(this.engine.cols - 1)
      + marks.mark(() => { this.returning = null })
  }

  dispose(): void {
    for (const handler of this.handlers) handler.dispose()
    this.lineHandler?.dispose()
  }

  /** The cursor waits on the last column after a full line; there it counts as being on it. */
  private get cursor(): Position {
    const { cursorX, cursorY } = this.engine.buffer.active
    return { x: Math.min(cursorX, this.engine.cols - 1), y: cursorY }
  }

  private downwards(request: RoomRequest): string {
    const { cols, rows, tagged, cursor } = request
    const room = Array.from({ length: rows }, (_, row) => this.rowText(request, row)).join(LINE_FEED)
    const toLastColumn = cols > 1 ? `${CSI}${cols - 1}C` : ''
    const behind = cursor === 'left' ? SETTLE : tagged ? toLastColumn + TAGGED_CELL : `${CSI}${cols}C`
    return this.begin(request) + room + behind + this.end(request, (work) => {
      const { baseY, cursorY } = this.engine.buffer.active
      return { line: baseY + cursorY - (rows - work.firstRow) + 1, rows: rows - work.firstRow }
    })
  }

  /** From the bottom to the top, so the cursor ends where it started and rows below the screen do no harm. */
  private upwards(request: RoomRequest): string {
    const { rows } = request
    const room = Array.from({ length: rows }, (_, index) => this.rowText(request, rows - 1 - index)).join(UP)
    return this.begin(request) + (rows > 1 ? `${CSI}${rows - 1}B` : '') + room + SETTLE + this.end(request, (work) => (
      { line: this.engine.buffer.active.baseY + work.start.y, rows: Math.min(rows, (work.reach ?? 0) + 1) }
    ))
  }

  private rowText({ picture, cols, tagged }: RoomRequest, row: number): string {
    return tagged ? `${CSI}${cols}X${tagText(picture, row, cols)}` : ''
  }

  private begin(request: RoomRequest): string {
    return this.marks.mark(() => {
      const start = this.cursor
      const cols = Math.min(request.cols, this.engine.cols - start.x)
      const skipped = cols < request.cols ? Math.max(0, request.rows - request.keepRows(cols)) : 0
      const firstRow = request.cursor === 'right' || request.cursor === 'left' ? skipped : 0
      this.work = { request, start, cols, skipped: firstRow, firstRow, reach: null, row: request.rows - 1 }
    }) + `${CSI}?${WRAP_MODE}l` + (request.tagged ? this.linesOff() : '')
  }

  /** A blank in the first cell of the picture tells how the program writes at the moment. */
  private linesOff(): string {
    return ` ${LEFT}` + this.marks.mark(() => {
      const { cursor, engine: { buffer: { active }, parser } } = this
      const cell = active.getLine(active.baseY + cursor.y)?.getCell(cursor.x, this.cell)
      const lines = LINES.filter(({ isOn }) => cell !== undefined && isOn(cell)).map(({ on }) => on)
      this.lineHandler?.dispose()
      this.lineHandler = parser.registerCsiHandler({ final: 'm' }, ([, ...on]) => on.length > 0 && !lines.includes(on.flat().join(':')))
    }) + LINES_OFF
  }

  private end({ tagged }: RoomRequest, place: (work: Work) => Pick<RoomSpot, 'line' | 'rows'>): string {
    return `${tagged ? LINES_ON : ''}${CSI}?${WRAP_MODE}h` + this.marks.mark(() => {
      const { work } = this
      this.work = null
      this.lineHandler?.dispose()
      this.lineHandler = null
      if (work === null) return
      const { request, start, cols, firstRow } = work
      request.done({ ...place(work), col: start.x, cols, firstRow })
    })
  }

  /** On the way up from a row that lies below the screen the cursor stays on the last line. */
  private skipsUp(): boolean {
    const { work } = this
    if (work === null) return false
    work.reach ??= this.cursor.y - work.start.y
    const isBelow = work.row > work.reach
    work.row -= 1
    return isBelow
  }

  private skipsLineFeed(): boolean {
    const { work } = this
    if (work === null || work.skipped === 0) return false
    work.skipped -= 1
    return true
  }

  /** Room is made without wrapping; afterwards the mode is what the program had set. */
  private setWrap(modes: readonly (number | number[])[], on: boolean): boolean {
    if (this.work !== null) return on && !this.wraps
    if (modes.includes(WRAP_MODE)) this.wraps = on
    return false
  }
}
