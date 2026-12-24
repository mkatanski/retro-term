import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CursorState } from '../contracts/cell-grid'
import { createBlinkClock } from './blink'

const CURSOR: CursorState = { col: 0, row: 0, visible: true, style: 'block', blink: true, focused: true, movedAt: 10.2 }

describe('createBlinkClock', () => {
  it('NFR-03 names the next change of a blinking cursor, twice a second from its last move', () => {
    const clock = createBlinkClock()
    const next = (t: number): number => clock.next(t, createCellGrid(2, 1), CURSOR, false)
    expect(next(10.2)).toBeCloseTo(10.7)
    expect(next(10.69)).toBeCloseTo(10.7)
    expect(next(10.71)).toBeCloseTo(11.2)
    expect(next(100)).toBeCloseTo(100.2)
  })

  it.each<[string, Partial<CursorState>]>([
    ['hidden', { visible: false }],
    ['steady', { blink: false }],
    ['out of focus', { focused: false }],
  ])('has nothing to do for a cursor that is %s', (_, patch) => {
    expect(createBlinkClock().next(11, createCellGrid(2, 1), { ...CURSOR, ...patch }, false)).toBe(Number.POSITIVE_INFINITY)
  })

  it('TERM-02 follows blinking text on the common clock, also after the grid has changed', () => {
    const clock = createBlinkClock()
    const grid = createCellGrid(3, 1)
    const steady = { ...CURSOR, blink: false }
    expect(clock.next(3.1, grid, steady, false)).toBe(Number.POSITIVE_INFINITY)
    grid.flags[2] = CellFlag.Blink
    grid.revision += 1
    expect(clock.next(3.1, grid, steady, false)).toBeCloseTo(3.5)
    grid.flags[2] = 0
    grid.revision += 1
    expect(clock.next(3.1, grid, steady, false)).toBe(Number.POSITIVE_INFINITY)
  })

  it('FX-08 nothing blinks under reduced motion', () => {
    const grid = createCellGrid(1, 1)
    grid.flags[0] = CellFlag.Blink
    expect(createBlinkClock().next(3, grid, CURSOR, true)).toBe(Number.POSITIVE_INFINITY)
  })
})
