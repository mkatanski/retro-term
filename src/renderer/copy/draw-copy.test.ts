import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { drawCopyLine } from './draw-copy'

const lastRow = ({ chars, cols, rows }: CellGrid): string => chars.slice((rows - 1) * cols).map((char) => (char === '' ? ' ' : char)).join('').trimEnd()
const drawn = (cols: number, count: string): CellGrid => {
  const grid = createCellGrid(cols, 3)
  drawCopyLine(grid, count)
  return grid
}

describe('SEL-01 the line of copy mode', () => {
  it('has its name, the count of a search, and the keys', () => {
    const grid = drawn(78, '4/4')
    expect(lastRow(grid)).toMatch(/^ COPY {2}4\/4 {10,}V SELECT {2}\/ FIND {2}N MORE {2}Y COPY {2}ESC LEAVE$/)
    expect((grid.flags[2 * 78] ?? 0) & CellFlag.Inverse).not.toBe(0)
    expect((grid.flags[2 * 78 + 7] ?? 0) & CellFlag.Inverse).toBe(0)
  })

  it('says nothing of matches without a search', () => {
    expect(lastRow(drawn(78, ''))).toMatch(/^ COPY {2} +V SELECT {2}\/ FIND {2}Y COPY {2}ESC LEAVE$/)
  })

  it('FIND-09 leaves out the hints one by one, then the count', () => {
    expect(lastRow(drawn(40, '12/345'))).toBe(' COPY  12/345         Y COPY  ESC LEAVE')
    expect(lastRow(drawn(20, '12/345'))).toBe(' COPY  12/345')
    expect(lastRow(drawn(9, '12/345'))).toBe(' COPY')
    expect(lastRow(drawn(4, '12/345'))).toBe('')
  })
})
