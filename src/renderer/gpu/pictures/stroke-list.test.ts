import { describe, expect, it } from 'vitest'
import { STROKE_FLOATS } from '../../contracts/pictures'
import { StrokeList } from './stroke-list'

const PEN = { width: 2, light: 1 }
const strokeAt = (list: StrokeList, index: number): number[] => [...list.strokes.subarray(index * STROKE_FLOATS, (index + 1) * STROKE_FLOATS)]

describe('VEC-01 StrokeList', () => {
  it('stores lines and dots', () => {
    const list = new StrokeList().line(1, 2, 3, 4, { width: 2, light: 0.5 }).dot(7, 8, PEN)
    expect(list.count).toBe(2)
    expect(strokeAt(list, 0)).toEqual([1, 2, 3, 4, 2, 0.5, 0, 0])
    expect(strokeAt(list, 1)).toEqual([7, 8, 7, 8, 2, 1, 0, 0])
  })

  it('takes over the strokes of another drawing', () => {
    const one = new StrokeList().line(1, 2, 3, 4, PEN)
    const other = new StrokeList()
    for (let index = 0; index < 300; index += 1) other.dot(index, 1, PEN)
    const { revision } = one
    one.add(other)
    expect(one.count).toBe(301)
    expect(strokeAt(one, 0)).toEqual([1, 2, 3, 4, 2, 1, 0, 0])
    expect(strokeAt(one, 300)).toEqual([299, 1, 299, 1, 2, 1, 0, 0])
    expect(one.revision).toBeGreaterThan(revision)
    // The other one may have room for more than it holds.
    expect(new StrokeList().add(new StrokeList()).count).toBe(0)
  })

  it('closes rectangles and circles', () => {
    expect(new StrokeList().rect(0, 0, 10, 5, PEN).count).toBe(4)
    const circle = new StrokeList().circle(50, 50, 20, PEN)
    const [x0, y0] = strokeAt(circle, 0)
    const [, , x1, y1] = strokeAt(circle, circle.count - 1)
    expect([x0, y0]).toEqual([50, 30])
    expect(x1).toBeCloseTo(50, 4)
    expect(y1).toBeCloseTo(30, 4)
  })

  it('measures angles clockwise from the top', () => {
    const quarter = new StrokeList().arc(0, 0, 10, 0, Math.PI / 2, PEN)
    const [, , x, y] = strokeAt(quarter, quarter.count - 1)
    expect(x).toBeCloseTo(10, 4)
    expect(y).toBeCloseTo(0, 4)
  })

  it('SEC-02 takes over another drawing as it is now', () => {
    const other = new StrokeList()
    for (let index = 0; index < 400; index += 1) other.dot(index, 1, PEN)
    const list = new StrokeList().dot(7, 7, PEN)
    const { revision } = list
    list.add(other)
    other.clear().dot(9, 9, PEN)
    expect(list.count).toBe(401)
    expect(strokeAt(list, 0)[0]).toBe(7)
    expect(strokeAt(list, 400)).toEqual([399, 1, 399, 1, 2, 1, 0, 0])
    expect(list.revision).toBeGreaterThan(revision)
  })

  it('grows, keeps what it holds, and starts over with a new revision', () => {
    const list = new StrokeList()
    for (let index = 0; index < 1000; index += 1) list.dot(index, 0, PEN)
    expect(list.count).toBe(1000)
    expect(strokeAt(list, 3)[0]).toBe(3)
    const { revision } = list
    expect(list.clear().count).toBe(0)
    expect(list.revision).toBeGreaterThan(revision)
  })
})
