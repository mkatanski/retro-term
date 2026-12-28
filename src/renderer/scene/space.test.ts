import type { SceneArea } from '@shared/api'
import { describe, expect, it } from 'vitest'
import type { GridMetrics } from '../contracts/render'
import { cellAt, spaceOf, toX, toY } from './space'

const METRICS: GridMetrics = { cols: 80, rows: 24, cellWidth: 10, cellHeight: 20, originX: 30, originY: 40 }
const area = (col: number, row: number, cols: number, rows: number): SceneArea => ({ col, row, cols, rows })

describe('SCENE-01 the space of a scene', () => {
  it('counts columns and rows of the whole screen without an area', () => {
    const space = spaceOf(null, null, METRICS)
    expect([toX(space, 0), toY(space, 0), toX(space, 80), toY(space, 24)]).toEqual([30, 40, 830, 520])
    expect(space.cells).toEqual({ left: 0, top: 0, right: 80, bottom: 24 })
    // Circles are round: their radius counts rows.
    expect(space.length).toBe(20)
  })

  it('SCENE-02 counts a negative column or row of the area from the right or lower edge', () => {
    const space = spaceOf(area(-20, -5, 20, 5), null, METRICS)
    expect(space.cells).toEqual({ left: 60, top: 19, right: 80, bottom: 24 })
    expect([toX(space, 0), toY(space, 1)]).toEqual([630, 440])
  })

  it('cuts an area to the screen, and counts from its first cell that is there', () => {
    expect(spaceOf(area(70, 20, 30, 30), null, METRICS).cells).toEqual({ left: 70, top: 20, right: 80, bottom: 24 })
    const wide = spaceOf(area(-100, 0, 100, 4), null, METRICS)
    expect(wide.cells).toEqual({ left: 0, top: 0, right: 80, bottom: 4 })
    expect(toX(wide, 0)).toBe(30)
    const beside = spaceOf(area(200, 0, 10, 4), null, METRICS)
    expect(beside.isEmpty).toBe(true)
  })

  it('REMOTE-42 counts from the part of the screen that its program has, and never leaves it', () => {
    const part = { left: 20, top: 4, right: 60, bottom: 14 }
    const whole = spaceOf(null, null, METRICS, part)
    expect(whole.cells).toEqual(part)
    expect([toX(whole, 0), toY(whole, 0)]).toEqual([30 + 200, 40 + 80])
    expect(whole.walls).toEqual({ left: 230, top: 120, right: 630, bottom: 320 })
    expect(spaceOf(area(-10, -2, 30, 30), null, METRICS, part).cells).toEqual({ left: 50, top: 12, right: 60, bottom: 14 })
    expect(spaceOf(area(2, 1, 5, 5), null, METRICS, part)).toMatchObject({ cells: { left: 22, top: 5, right: 27, bottom: 10 }, walls: whole.walls })
    expect(spaceOf(area(-100, 0, 20, 5), null, METRICS, part).isEmpty).toBe(true)
    // The window may have got smaller a moment before.
    expect(spaceOf(null, null, { ...METRICS, cols: 40, rows: 10 }, part).cells).toEqual({ left: 20, top: 4, right: 40, bottom: 10 })
    expect(spaceOf(null, null, METRICS).walls).toBeNull()
  })

  it('fits own units into the middle of the area with one scale for both axes', () => {
    // 800 x 480 px for 100 x 100 units: 4.8 px each, 480 px wide.
    const square = spaceOf(null, [100, 100], METRICS)
    expect(square.length).toBeCloseTo(4.8, 9)
    expect([toX(square, 0), toX(square, 100)]).toEqual([30 + 160, 830 - 160])
    expect([toY(square, 0), toY(square, 100)]).toEqual([40, 520])
    const flat = spaceOf(area(0, 0, 40, 10), [400, 100], METRICS)
    expect([toX(flat, 400), toY(flat, 0), toY(flat, 100)]).toEqual([430, 90, 190])
    // Things may be drawn beside the units as long as they stay in the area.
    expect([flat.top, flat.bottom]).toEqual([40, 240])
  })

  it('NFR-09 stays finite with the smallest units there are', () => {
    const { across, originX, originY } = spaceOf(null, [Number.MIN_VALUE, Number.MIN_VALUE], METRICS)
    for (const value of [across * 1e4, originX, originY]) expect(Math.abs(value)).toBeLessThan(1e12)
  })

  it('finds the cell a position is in', () => {
    const cells = spaceOf(area(10, 5, 20, 10), null, METRICS)
    expect(cellAt(cells, METRICS, [3, 2])).toEqual({ x: 13, y: 7 })
    expect(cellAt(cells, METRICS, [3.5, 2.9])).toEqual({ x: 13.5, y: 7 })
    const units = spaceOf(null, [80, 48], METRICS)
    expect(cellAt(units, METRICS, [40, 47])).toEqual({ x: 40, y: 23 })
  })

  it('counts the far edge of own units to the last cell, for they have no cells of their own', () => {
    const units = spaceOf(null, [80, 48], METRICS)
    expect(cellAt(units, METRICS, [80, 48])).toEqual({ x: 80, y: 23 })
    expect(cellAt(spaceOf(null, null, METRICS), METRICS, [0, 24])).toEqual({ x: 0, y: 24 })
  })
})
