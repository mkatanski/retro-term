import { afterEach, describe, expect, it } from 'vitest'
import { CellFlag, underlineStyleOf } from '../contracts/cell-grid'
import { createTestSession, screenText, type TestSession } from '../terminal/testing'
import { RoomMaker, type RoomRequest, type RoomSpot } from './room'
import { isUntouched } from './row-tags'
import { StreamMarks } from './stream-marks'

interface Setup extends TestSession {
  readonly room: (request: Partial<RoomRequest> & Pick<RoomRequest, 'cols' | 'rows'>) => string
  readonly spots: RoomSpot[]
  /** Rows of the last picture whose cells are all as they were left. */
  readonly intactRows: () => number[]
  readonly cursor: () => [number, number]
}

const open: Setup[] = []

function setUp(cols = 20, rows = 6): Setup {
  const test = createTestSession(cols, rows)
  const { engine } = test.session
  const maker = new RoomMaker(engine, new StreamMarks(engine.parser))
  const spots: RoomSpot[] = []
  let last: RoomRequest | null = null
  const setup: Setup = {
    ...test,
    spots,
    room: (request) => {
      last = { picture: 1, cursor: 'right', tagged: true, keepRows: () => request.rows, done: (spot) => { spots.push(spot) }, ...request }
      return maker.make(last)
    },
    intactRows: () => {
      const spot = spots.at(-1)
      const request = last
      const buffer = engine.buffer.active
      if (spot === undefined || request === null) return []
      return Array.from({ length: spot.rows }, (_, row) => row).filter((row) => {
        const line = buffer.getLine(spot.line + row)
        return Array.from({ length: spot.cols }, (_, col) => col).every((col) => {
          const cell = line?.getCell(spot.col + col)
          return cell !== undefined && isUntouched(cell, col, {
            picture: 1, row: spot.firstRow + row, cols: spot.cols, clipped: spot.cols < request.cols,
            closed: request.cursor === 'right' && row === spot.rows - 1,
          })
        })
      })
    },
    cursor: () => [engine.buffer.active.cursorX, engine.buffer.active.cursorY],
  }
  open.push(setup)
  return setup
}

afterEach(() => {
  for (const { session } of open.splice(0)) session.dispose()
})

describe('RoomMaker (IMG-01)', () => {
  it('gives the text behind it the line that it would have had, of its kind and colour, and the picture none (TEXT-12)', async () => {
    const styleOf = (flags = 0): string | null => ((flags & CellFlag.Underline) === 0 ? null : underlineStyleOf(flags))
    for (const [sgr, style, color] of [
      ['4', 'straight', null], ['4:2', 'double', null], ['4:3', 'curly', null], ['4:4', 'dotted', null], ['4:5', 'dashed', null], ['21', 'double', null],
      ['4:3;58;2;1;2;3', 'curly', 0x010203], ['4:3;58:2::1:2:3;7;9;53', 'curly', 0x010203], ['58;2;1;2;3', null, null], ['0', null, null],
    ] as const) {
      const { room, feed, session, intactRows } = setUp()
      await feed(`\x1b[${sgr}ma${room({ cols: 4, rows: 2 })}b`)
      session.sync()
      const { flags, underlineColor, cols } = session.grid
      const [before, behind] = [0, cols + 5]
      expect(intactRows(), sgr).toEqual([0, 1])
      expect(flags[behind], sgr).toBe(flags[before])
      expect(styleOf(flags[behind]), sgr).toBe(style)
      expect(underlineColor[behind], sgr).toBe(color ?? underlineColor[before])
      expect(Array.from({ length: 4 }, (_, col) => styleOf(flags[1 + col])), sgr).toEqual([null, null, null, null])
    }
  })

  it('keeps the colour for lines that are still to come', async () => {
    const { room, feed, session } = setUp()
    await feed(`\x1b[58;2;1;2;3m${room({ cols: 4, rows: 1 })}\x1b[4mb`)
    session.sync()
    expect(session.grid.underlineColor[4]).toBe(0x010203)
  })

  it('reserves the rows and leaves the cursor right behind the picture on its last row', async () => {
    const { room, feed, frame, session, spots, intactRows, cursor } = setUp()
    await feed(`ab${room({ cols: 12, rows: 3 })}`)
    expect(cursor()).toEqual([14, 2])
    expect(spots).toEqual([{ line: 0, col: 2, rows: 3, cols: 12, firstRow: 0 }])
    expect(intactRows()).toEqual([0, 1, 2])
    await frame('end')
    expect(screenText(session)).toEqual(['ab', '', '              end', '', '', ''])
  })

  it('goes to the start of the last row for sixel', async () => {
    const { room, feed, intactRows, cursor } = setUp()
    await feed(`ab${room({ cols: 12, rows: 3, cursor: 'left' })}`)
    expect(cursor()).toEqual([2, 2])
    expect(intactRows()).toEqual([0, 1, 2])
  })

  it('blanks what is under the picture and nothing else', async () => {
    const { room, frame, session } = setUp(10, 3)
    await frame(`${'x'.repeat(30)}\x1b[1;3H${room({ cols: 4, rows: 2 })}`)
    expect(screenText(session)).toEqual(['xx    xxxx', 'xx    xxxx', 'xxxxxxxxxx'])
  })

  it('scrolls when the picture does not fit below the cursor', async () => {
    const { room, feed, spots, intactRows, cursor, session } = setUp(20, 6)
    await feed(`1\r\n2\r\n3\r\n4\r\n${room({ cols: 5, rows: 4 })}`)
    expect(session.engine.buffer.active.baseY).toBe(2)
    expect(cursor()).toEqual([5, 5])
    expect(spots[0]).toMatchObject({ line: 4, rows: 4 })
    expect(intactRows()).toEqual([0, 1, 2, 3])
  })

  it('reserves room for a picture higher than the screen', async () => {
    const { room, feed, spots, intactRows, cursor } = setUp(20, 4)
    await feed(`top\r\n${room({ cols: 11, rows: 40 })}\r\nbelow`)
    expect(spots[0]).toMatchObject({ line: 1, rows: 40 })
    expect(intactRows()).toHaveLength(40)
    expect(cursor()).toEqual([5, 3])
  })

  it('stops at the right edge, wherever the picture starts', async () => {
    for (let col = 0; col < 20; col += 1) {
      for (const cursor of ['right', 'left', 'stay'] as const) {
        const { room, feed, spots, intactRows, cursor: position } = setUp(20, 6)
        await feed(`\x1b[2;${col + 1}H${room({ cols: 30, rows: 3, cursor })}`)
        expect(spots[0]).toMatchObject({ line: 1, col, rows: 3, cols: 20 - col })
        expect(intactRows()).toEqual([0, 1, 2])
        expect(position()).toEqual([cursor === 'right' ? 20 : col, cursor === 'stay' ? 1 : 3])
      }
    }
  })

  it('writes on behind a picture that ends at the edge as behind any full line', async () => {
    const { room, frame, session } = setUp(10, 4)
    await frame(`${room({ cols: 10, rows: 2 })}next`)
    expect(screenText(session)).toEqual(['', '', 'next', ''])
  })

  it('leaves the cursor alone when asked to, and cuts the picture off at the bottom', async () => {
    const { room, feed, spots, intactRows, cursor, session } = setUp(20, 6)
    await feed(`\x1b[5;4H${room({ cols: 12, rows: 4, cursor: 'stay' })}`)
    expect(cursor()).toEqual([3, 4])
    expect(session.engine.buffer.active.baseY).toBe(0)
    expect(spots).toEqual([{ line: 4, col: 3, rows: 2, cols: 12, firstRow: 0 }])
    expect(intactRows()).toEqual([0, 1])
  })

  it('draws at the top left and returns in sixel display mode', async () => {
    for (const [row, col] of [[1, 1], [4, 9], [6, 20]] as const) {
      const { room, feed, spots, intactRows, cursor } = setUp(20, 6)
      await feed(`\x1b[${row};${col}H${room({ cols: 12, rows: 8, cursor: 'home' })}`)
      expect(cursor()).toEqual([col - 1, row - 1])
      expect(spots[0]).toMatchObject({ line: 0, col: 0, rows: 6 })
      expect(intactRows()).toEqual([0, 1, 2, 3, 4, 5])
    }
  })

  it('gives rows back when the picture turns out smaller at the cursor', async () => {
    const { room, feed, spots, intactRows, cursor } = setUp(20, 8)
    await feed(`\x1b[1;11H${room({ cols: 20, rows: 6, keepRows: (cols) => (cols === 10 ? 3 : 6) })}`)
    expect(spots).toEqual([{ line: 0, col: 10, rows: 3, cols: 10, firstRow: 3 }])
    expect(intactRows()).toEqual([0, 1, 2])
    expect(cursor()).toEqual([20, 2])
  })

  it('moves without touching a cell for pictures behind the text', async () => {
    const { room, frame, session, cursor, spots } = setUp(10, 3)
    await frame(`${'x'.repeat(30)}\x1b[1;3H${room({ cols: 4, rows: 2, tagged: false })}`)
    expect(screenText(session)).toEqual(['xxxxxxxxxx', 'xxxxxxxxxx', 'xxxxxxxxxx'])
    expect(cursor()).toEqual([6, 1])
    expect(spots[0]).toMatchObject({ line: 0, rows: 2, cols: 4 })
  })

  it('leaves the state of the program as it was: wrapping, saved cursor, colours', async () => {
    const { room, frame, session } = setUp(10, 6)
    await frame(`\x1b[2;2H\x1b7\x1b[32m${room({ cols: 5, rows: 2 })}g\x1b8s`)
    expect(session.grid.fg[2 * 10 + 6]).not.toBe(0)
    expect(session.grid.chars[1 * 10 + 1]).toBe('s')
    await frame(`\x1b[H\x1b[?7l${room({ cols: 5, rows: 1 })}\x1b[1;8Habcdef`)
    expect(screenText(session)[0]).toBe('       abf')
    await frame(`\x1b[H\x1b[?7h${room({ cols: 5, rows: 1 })}\x1b[1;8Habcdef`)
    expect(screenText(session).slice(0, 2)).toEqual(['       abc', 'def'])
  })

  it('works in a scroll region', async () => {
    const { room, feed, spots, intactRows, cursor } = setUp(20, 8)
    await feed(`\x1b[2;5r\x1b[4;1H${room({ cols: 12, rows: 3 })}`)
    expect(cursor()).toEqual([12, 4])
    expect(spots[0]).toMatchObject({ line: 2, rows: 3 })
    expect(intactRows()).toEqual([0, 1, 2])
  })
})
