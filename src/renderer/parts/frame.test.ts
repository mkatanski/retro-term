import { marksOf, type ScreenPart } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createTestSession } from '../terminal/testing'
import { frameOf } from './frame'

const PART: ScreenPart = { marks: '0123456789abcdef', cols: 8, rows: 3 }
const [FIRST, LAST] = marksOf(PART.marks)
const at = (row: number, col: number, text: string): string => `\x1b[${row + 1};${col + 1}H${text}`

const found = async (text: string, part = PART): Promise<ReturnType<typeof frameOf>> => {
  const { session, frame } = createTestSession(20, 6)
  await frame(text)
  return frameOf(session.screenMarks, part)
}

describe('REMOTE-42 the part of the screen between two marks', () => {
  it('goes from the first to the last one, both included', async () => {
    expect(await found(at(1, 4, FIRST) + at(3, 11, LAST))).toEqual({ left: 4, top: 1, right: 12, bottom: 4 })
  })

  it.each([
    ['there is only the first one', at(1, 4, FIRST)],
    ['there is only the last one', at(3, 11, LAST)],
    ['the first one is there twice', at(1, 4, FIRST) + at(0, 0, FIRST) + at(3, 11, LAST)],
    ['the last one is there twice', at(1, 4, FIRST) + at(3, 11, LAST) + at(5, 0, LAST)],
    ['they are too far apart, as while tmux draws a smaller pane', at(1, 4, FIRST) + at(3, 12, LAST)],
    ['or too close', at(1, 4, FIRST) + at(2, 11, LAST)],
    ['the last one stands before the first', at(3, 11, FIRST) + at(1, 4, LAST)],
    ['they are those of another program', marksOf('fedcba9876543210').map((mark, index) => at(1 + 2 * index, 4 + 7 * index, mark)).join('')],
    ['one has a sign too many', at(1, 4, `${FIRST}\u0305`) + at(3, 11, LAST)],
    ['nothing is there', ''],
  ])('is not known when %s', async (_, text) => {
    expect(await found(text)).toBeNull()
  })

  it('can be one row or one column, but not one cell', async () => {
    expect(await found(at(2, 4, FIRST) + at(2, 11, LAST), { ...PART, rows: 1 })).toEqual({ left: 4, top: 2, right: 12, bottom: 3 })
    expect(await found(at(2, 4, FIRST) + at(4, 4, LAST), { ...PART, cols: 1 })).toEqual({ left: 4, top: 2, right: 5, bottom: 5 })
    expect(await found(at(2, 4, FIRST) + at(2, 4, LAST), { ...PART, cols: 1, rows: 1 })).toBeNull()
  })
})
