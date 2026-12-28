import { describe, expect, it } from 'vitest'
import { STROKE_FLOATS } from '../contracts/pictures'
import { MOST_COVER, MOST_STROKES, MOST_WORK, Brush } from './brush'
import { TURN } from './curve'

const all = (brush: Brush): number[][] =>
  Array.from({ length: brush.count }, (_, index) => [...brush.strokes.subarray(index * STROKE_FLOATS, index * STROKE_FLOATS + 6)].map((value) => Math.round(value * 1000) / 1000))
const started = (): Brush => {
  const brush = new Brush()
  brush.begin(1000, 500)
  brush.clipTo({ left: 100, top: 100, right: 300, bottom: 200 })
  return brush
}

describe('SCENE-02 the brush keeps to the area of its scene', () => {
  it('cuts strokes at its edges and drops those outside', () => {
    const brush = started()
    brush.stroke(150, 150, 250, 150, 2, 0.5)
    brush.stroke(50, 150, 350, 150, 2, 0.5)
    brush.stroke(200, 0, 200, 150, 2, 0.5)
    brush.stroke(0, 0, 90, 400, 2, 0.5)
    brush.stroke(80, 120, 120, 80, 2, 0.5)
    brush.stroke(0, 0, 400, 300, 2, 0.5)
    expect(all(brush)).toEqual([
      [150, 150, 250, 150, 2, 0.5], [100, 150, 300, 150, 2, 0.5], [200, 100, 200, 150, 2, 0.5], [100, 100, 100, 100, 2, 0.5], [133.333, 100, 266.667, 200, 2, 0.5],
    ])
  })

  it('REMOTE-42 between walls the pen does not reach over them either', () => {
    const brush = started()
    const walls = { left: 100, top: 100, right: 400, bottom: 200 }
    brush.clipTo({ ...walls, right: 300 }, walls)
    brush.stroke(100, 100, 300, 100, 3, 0.5)
    brush.stroke(300, 0, 300, 400, 3, 0.5)
    brush.stroke(100, 200, 100, 200, 9, 0.5)
    brush.stroke(150, 150, 250, 150, 99, 0.5)
    brush.stroke(150, 150, 250, 150, 100, 0.5)
    // With its soft edge of half a pixel. The other side is no wall.
    expect(all(brush)).toEqual([[102, 102, 300, 102, 3, 0.5], [300, 102, 300, 198, 3, 0.5], [105, 195, 105, 195, 9, 0.5], [150, 150, 250, 150, 99, 0.5]])
    brush.clipTo(walls)
    brush.stroke(100, 150, 400, 150, 3, 0.5)
    expect(all(brush).at(-1)).toEqual([100, 150, 400, 150, 3, 0.5])
  })

  it('draws dots, and none outside', () => {
    const brush = started()
    brush.stroke(200, 150, 200, 150, 5, 1)
    brush.stroke(99, 150, 99, 150, 5, 1)
    expect(all(brush)).toEqual([[200, 150, 200, 150, 5, 1]])
  })

  it('takes the light that a stroke can have, and nothing that cannot be seen', () => {
    const brush = started()
    brush.line(110, 110, 120, 110, { width: 1, light: 7 })
    brush.line(110, 110, 120, 110, { width: 1, light: 0 })
    expect(all(brush)).toEqual([[110, 110, 120, 110, 1, 2]])
  })

  it('turns clockwise around a point, and cuts after that', () => {
    const brush = started()
    brush.turn(TURN / 4, 200, 150)
    brush.stroke(200, 150, 240, 150, 1, 1)
    brush.stroke(200, 150, 280, 150, 1, 1)
    brush.straight()
    brush.stroke(200, 150, 240, 150, 1, 1)
    expect(all(brush)).toEqual([[200, 150, 200, 190, 1, 1], [200, 150, 200, 200, 1, 1], [200, 150, 240, 150, 1, 1]])
  })

  it('has a window that turns with what is drawn in it', () => {
    const brush = started()
    brush.turn(TURN / 4, 200, 150)
    brush.openWindow({ left: 190, top: 140, right: 220, bottom: 160 })
    brush.stroke(150, 150, 400, 150, 1, 1)
    brush.closeWindow()
    expect(all(brush)).toEqual([[200, 140, 200, 170, 1, 1]])
  })

  it('knows which part of an unturned drawing can be seen', () => {
    const brush = started()
    expect(brush.reach).toEqual({ top: 100, bottom: 200 })
    brush.turn(TURN / 4, 200, 150)
    expect(brush.reach.top).toBeCloseTo(50, 9)
    expect(brush.reach.bottom).toBeCloseTo(250, 9)
  })
})

describe('API-08 the brush has an end', () => {
  it('takes so many strokes, says that it is full, and can go back to where it was', () => {
    const brush = started()
    brush.stroke(150, 150, 160, 150, 1, 1)
    const mark = brush.mark()
    for (let index = 0; index < MOST_STROKES + 5; index += 1) brush.stroke(200, 150, 200, 150, 1, 1)
    expect(brush.count).toBe(MOST_STROKES)
    expect(brush.isFull).toBe(true)
    brush.backTo(mark)
    expect(brush.isFull).toBe(false)
    expect(all(brush)).toEqual([[150, 150, 160, 150, 1, 1]])
  })

  it('covers the screen so many times and no more, because every layer costs the GPU the same again', () => {
    const brush = started()
    let strokes = 0
    while (!brush.isFull && strokes < MOST_STROKES) {
      brush.stroke(100, 150, 300, 150, 16, 1)
      strokes += 1
    }
    expect(brush.isFull).toBe(true)
    expect(strokes * 200 * 16).toBeLessThan(1.1 * MOST_COVER * 1000 * 500)
  })

  it('NFR-09 counts what it is asked to draw, also where nobody sees it, and has enough of that, too', () => {
    const brush = started()
    brush.stroke(150, 150, 160, 150, 1, 1)
    brush.stroke(0, 0, 10, 0, 1, 1)
    brush.stroke(150, 150, 160, 150, 1, 0)
    expect([brush.count, brush.work]).toEqual([1, 3])
    const mark = brush.mark()
    let asked = 0
    while (!brush.isFull && asked < 10 * MOST_WORK) {
      brush.stroke(0, 0, 10, 0, 1, 1)
      asked += 1
    }
    expect(brush.isFull).toBe(true)
    expect(asked).toBeLessThanOrEqual(MOST_WORK)
    // Going back gives the strokes back, not the time they took.
    brush.backTo(mark)
    expect(brush.work).toBe(MOST_WORK)
    brush.stroke(150, 150, 160, 150, 1, 1)
    expect(brush.isFull).toBe(true)
  })

  it('API-08 gives everybody who has yet to draw an even share, and what others have left', () => {
    const brush = started()
    const fill = (): number => {
      const before = brush.count
      while (!brush.isFull) brush.stroke(200, 150, 200, 150, 1, 1)
      return brush.count - before
    }
    brush.allot(4)
    expect(fill()).toBe(MOST_STROKES / 4)
    brush.allot(3)
    brush.stroke(200, 150, 200, 150, 1, 1)
    brush.allot(2)
    expect(fill()).toBeGreaterThan(MOST_STROKES / 3)
    brush.allot(1)
    expect(fill()).toBeGreaterThan(MOST_STROKES / 3)
    expect(brush.count).toBe(MOST_STROKES)
  })

  it('NFR-08 takes light from a stroke, piece by piece, or from all of it when there is no room for pieces', () => {
    const brush = started()
    brush.stroke(100, 150, 200, 150, 2, 2)
    brush.dim(0, [0.25, 0.75, 1], [2, 0.5, 0.25])
    expect(all(brush)).toEqual([[100, 150, 125, 150, 2, 2], [125, 150, 175, 150, 2, 0.5], [175, 150, 200, 150, 2, 0.25]])
    brush.dim(1, [1], [0.25])
    expect(all(brush)[1]).toEqual([125, 150, 175, 150, 2, 0.25])
    while (!brush.isFull) brush.stroke(200, 150, 200, 150, 1, 1)
    const { count } = brush
    brush.dim(0, [0.5, 1], [2, 0.5])
    expect([brush.count, all(brush)[0]]).toEqual([count, [100, 150, 125, 150, 2, 0.5]])
  })

  it('starts over with a new revision', () => {
    const brush = started()
    brush.stroke(200, 150, 200, 150, 1, 1)
    const { revision } = brush
    brush.begin(1000, 500)
    expect(brush.count).toBe(0)
    expect(brush.revision).toBeGreaterThan(revision)
  })
})
