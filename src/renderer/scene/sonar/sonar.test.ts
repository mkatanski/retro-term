import type { SonarEcho } from '@shared/api'
import { describe, expect, it } from 'vitest'
import type { GridMetrics } from '../../contracts/render'
import { TURN } from '../curve'
import { createSonar, type Sonar, type SonarPicture, type SonarView } from './sonar'
import { createBoard } from './tags'

const METRICS: GridMetrics = { cols: 80, rows: 24, cellWidth: 10, cellHeight: 20, originX: 0, originY: 0 }
const VIEW: SonarView = { scope: { cx: 400, cy: 240, radius: 180, unit: 1, bearings: true }, metrics: METRICS, still: false, tube: { phosphor: 'amber', effects: 'full' } }
const STILL: SonarView = { ...VIEW, still: true }
const echo = (id: string, bearing: number, label = ''): SonarEcho => ({ id, bearing, distance: 0.5, size: 0.5, light: 0.7, label })
const picture = (more: Partial<SonarPicture> = {}): SonarPicture => ({ sweep: 4, rings: [{ at: 1, label: '10' }], scale: false, echoes: [], ...more })

interface Line { readonly x: number; readonly y: number; readonly light: number }
const frame = (sonar: Sonar, t: number, view = VIEW): Line[] => {
  const lines: Line[] = []
  sonar.advance(t, view.still)
  sonar.letter(t, view, createBoard(METRICS.cols, METRICS.rows))
  sonar.draw(t, view, { line: (_x, _y, x, y, { light }) => lines.push({ x, y, light }) })
  sonar.painted()
  return lines
}
/** Where the beam points, radians. */
const beam = (lines: readonly Line[]): number => {
  const { x, y } = lines.reduce((best, line) => (line.light > best.light ? line : best))
  return (Math.atan2(x - 400, 240 - y) + TURN) % TURN
}
const texts = ({ tags }: Sonar): string[] => tags.map(({ text }) => text)

describe('SCENE-04 a sonar', () => {
  it('starts its beam straight up and turns it clockwise', () => {
    const sonar = createSonar()
    sonar.set(10, picture())
    expect(beam(frame(sonar, 11))).toBeCloseTo(TURN / 4, 1)
    expect(beam(frame(sonar, 13))).toBeCloseTo((TURN * 3) / 4, 1)
  })

  it('goes on from where the beam is when it gets another speed', () => {
    const sonar = createSonar()
    sonar.set(0, picture())
    const before = beam(frame(sonar, 1))
    sonar.set(1, picture({ sweep: 40 }))
    expect(beam(frame(sonar, 1.001))).toBeCloseTo(before, 1)
    expect(beam(frame(sonar, 2))).toBeCloseTo(before + TURN / 40, 1)
  })

  it('has no beam and shows echoes at once without a sweep, and where nothing may move', () => {
    for (const [sweep, view] of [[0, VIEW], [4, STILL]] as const) {
      const sonar = createSonar()
      sonar.set(0, picture({ sweep, echoes: [echo('a', 90, 'A'), echo('b', 270, 'B')] }))
      const first = frame(sonar, 0, view)
      expect(texts(sonar)).toEqual(['A', 'B'])
      expect(frame(sonar, 1.7, view)).toEqual(first)
      sonar.set(2, picture({ sweep, echoes: [echo('b', 270, 'B')] }))
      frame(sonar, 2, view)
      expect(texts(sonar)).toEqual(['B'])
    }
  })

  it('writes the label of an echo when the beam strikes it, the first of the list first', () => {
    const sonar = createSonar(2)
    sonar.set(0, picture({ echoes: [echo('a', 300, 'LAST'), echo('b', 90, 'FIRST'), echo('c', 100, 'SECOND')] }))
    frame(sonar, 0.5)
    expect(texts(sonar)).toEqual([])
    frame(sonar, 2)
    expect(texts(sonar)).toEqual(['FIRST', 'SECOND'])
    frame(sonar, 3.9)
    expect(texts(sonar)).toEqual(['LAST', 'FIRST'])
  })

  it('counts the cells of wide letters', () => {
    // The echo is in column 73: there is room for four cells at its right, not for eight.
    const nearTheEdge = { ...VIEW, scope: { ...VIEW.scope, cx: 640 } }
    const columnOf = (label: string): number | undefined => {
      const sonar = createSonar()
      sonar.set(0, picture({ sweep: 0, echoes: [echo('a', 90, label)] }))
      frame(sonar, 0, nearTheEdge)
      return sonar.tags[0]?.col
    }
    expect(columnOf('ABCD')).toBe(75)
    expect(columnOf('日本日本')).toBe(73 - 1 - 8)
  })
})
