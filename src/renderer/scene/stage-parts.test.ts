import type { ChartElement, GaugeElement, RectElement, Scene, SceneElement, SonarElement, TextElement } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { STROKE_FLOATS } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import type { Region } from './space'
import { createStage, type Stage, type StageFrame, type StageView } from './stage'

const METRICS: GridMetrics = { cols: 80, rows: 24, cellWidth: 10, cellHeight: 20, originX: 30, originY: 40 }
const FRAME = { left: 40, top: 6, right: 70, bottom: 18 }
const NEVER = Number.POSITIVE_INFINITY

const drawn = { blink: 0, light: 1, width: 1.5, spin: 0 }
const text = (id: string, words: string, x: number, y: number, more: Partial<TextElement> = {}): TextElement =>
  ({ type: 'text', id, blink: 0, at: [x, y], text: words, align: 'left', tone: 'normal', ...more })
const rect = (id: string, more: Partial<RectElement> = {}): RectElement => ({ type: 'rect', id, ...drawn, fill: 0, at: [0, 0], size: [30, 12], ...more })
const sonar: SonarElement = {
  type: 'sonar', id: 's', blink: 0, center: [15, 6], radius: 14, sweep: 0, rings: [{ at: 0.5, label: '10' }], scale: true,
  echoes: Array.from({ length: 24 }, (_, index) => ({ id: `e${index}`, bearing: index * 15, distance: 0.45, size: 0.5, light: 0.7, label: `contact ${index}` })),
}
const chart: ChartElement = { type: 'chart', id: 'c', ...drawn, width: 16, at: [-5, -5], size: [60, 40], kind: 'area', values: [1, 9, 3, 7], capacity: 4, min: 0, max: 10, grid: [3, 3] }
const gauge: GaugeElement = { type: 'gauge', id: 'g', ...drawn, width: 8, center: [28, 11], radius: 9, value: 0.2, min: 0, max: 1, ticks: 5, label: 'LOAD OF THE MACHINE' }
const scene = (elements: readonly SceneElement[], more: Partial<Scene> = {}): Scene =>
  ({ id: 'hud', place: 'terminal', area: null, view: null, opaque: false, elements, ...more })

const terminal = (): CellGrid => {
  const grid = createCellGrid(METRICS.cols, METRICS.rows)
  grid.chars.fill('.')
  return grid
}
const row = ({ chars, cols }: CellGrid, index: number): string => chars.slice(index * cols, (index + 1) * cols).map((char) => char || ' ').join('')
const strokes = ({ vectors }: StageFrame): number[][] =>
  Array.from({ length: vectors?.count ?? 0 }, (_, index) => [...(vectors?.strokes ?? []).slice(index * STROKE_FLOATS, index * STROKE_FLOATS + 6)])

/** A stage on which owner 1 has a part of the screen, and all others the whole of it. */
function setUp(mayFlash = true) {
  const stage = createStage({ mayFlash: () => mayFlash })
  const state: { region: Region } = { region: FRAME }
  const under = terminal()
  const view: StageView = { metrics: METRICS, scale: 1, still: false, tube: { phosphor: 'p7', effects: 'full' }, regionOf: (owner) => (owner === 1 ? state.region : 'everywhere') }
  const show = (one: Scene, owner = 1, t = 0): void => { stage.show(`${owner}:${one.id}`, one, t, owner) }
  return { stage, state, under, show, view, frame: (t = 0, scale = 1) => stage.frame(t, under, { ...view, scale }) }
}

/** Nothing of the pens nor of the letters is beyond these cells, and nothing there is hidden. */
function expectWithin(frame: StageFrame, stage: Stage, { left, top, right, bottom } = FRAME): void {
  for (const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, width = 0] of strokes(frame)) {
    expect(Math.min(x0, x1) - width / 2).toBeGreaterThanOrEqual(30 + left * 10)
    expect(Math.max(x0, x1) + width / 2).toBeLessThanOrEqual(30 + right * 10)
    expect(Math.min(y0, y1) - width / 2).toBeGreaterThanOrEqual(40 + top * 20)
    expect(Math.max(y0, y1) + width / 2).toBeLessThanOrEqual(40 + bottom * 20)
  }
  for (let index = 0; index < METRICS.rows; index += 1) {
    const line = row(frame.grid, index)
    expect(index >= top && index < bottom ? line.slice(0, left) + line.slice(right) : line).toMatch(/^\.+$/)
  }
  for (const area of stage.covered) expect(area.left >= left && area.top >= top && area.right <= right && area.bottom <= bottom).toBe(true)
}

describe('REMOTE-42 scenes of a program that has a part of the screen', () => {
  it('count from the first cell of the part, and fill it without an area', () => {
    const { stage, show, frame } = setUp()
    show(scene([text('a', 'corner', 0, 0), text('b', 'edge', 30, 11, { align: 'right' })], { opaque: true }))
    const { grid } = frame()
    expect(row(grid, 6)).toBe(`${'.'.repeat(40)}corner${' '.repeat(24)}${'.'.repeat(10)}`)
    expect(row(grid, 17)).toBe(`${'.'.repeat(40)}${' '.repeat(26)}edge${'.'.repeat(10)}`)
    expect(stage.covered).toEqual([FRAME])
    expect(stage.shownIn(1)).toEqual(FRAME)
  })

  it('an area counts from there, a negative one from its right and lower edge, and what is beyond is cut off', () => {
    const { stage, show, frame } = setUp()
    show(scene([], { opaque: true, area: { col: 2, row: 1, cols: 5, rows: 3 } }))
    frame()
    expect(stage.covered).toEqual([{ left: 42, top: 7, right: 47, bottom: 10 }])
    show(scene([], { opaque: true, area: { col: -4, row: -2, cols: 40, rows: 20 } }))
    frame(1)
    expect(stage.covered).toEqual([{ left: 66, top: 16, right: 70, bottom: 18 }])
    show(scene([], { opaque: true, area: { col: 30, row: 0, cols: 5, rows: 5 } }))
    frame(2)
    expect(stage.covered).toEqual([])
  })

  it('units of a scene fit into the part', () => {
    const { show, frame } = setUp()
    show(scene([{ type: 'dot', id: 'd', ...drawn, at: [50, 50] }], { view: [100, 100] }))
    expect(strokes(frame())[0]?.slice(0, 2)).toEqual([30 + 55 * 10, 40 + 12 * 20])
  })

  it.each<readonly [string, readonly SceneElement[]]>([
    ['a border', [rect('r')]],
    ['a border of the thickest pen', [rect('r', { width: 16 })]],
    ['a surface', [rect('r', { fill: 1, at: [-9, -9], size: [90, 90] })]],
    ['a surface that turns', [rect('r', { fill: 1, spin: 45, size: [40, 12] })]],
    ['a circle over the edge', [{ type: 'circle', id: 'c', ...drawn, width: 9, fill: 0.5, center: [30, 12], radius: 9 }]],
    ['a line across everything', [{ type: 'line', id: 'l', ...drawn, width: 12, points: [[-40, -6], [60, 30], [15, 0], [30, 0], [30, 12]] }]],
    ['dots in the corners', [[0, 0], [30, 0], [0, 12], [30, 12]].map(([x = 0, y = 0], index) => ({ type: 'dot' as const, id: `${index}`, ...drawn, width: 16, at: [x, y] as const }))],
    ['a sonar with its labels', [sonar]], ['a chart', [chart]], ['a gauge', [gauge]],
    ['text over both edges', [text('a', 'x'.repeat(90), -20, 3), text('b', 'above', 3, -1), text('c', 'below', 3, 12), text('d', '日'.repeat(30), -3, 5)]],
  ])('nothing of %s leaves it, neither light nor letters', (_, elements) => {
    for (const opaque of [false, true]) {
      const { stage, show, frame } = setUp()
      show(scene(elements, { opaque }))
      for (const [t, scale] of [[0, 1], [0.7, 1], [1.4, 2.5]] as const) {
        const shown = frame(t, scale)
        expect(strokes(shown).length + (shown.grid.chars.some((char) => char !== '.') ? 1 : 0)).toBeGreaterThan(0)
        expectWithin(shown, stage)
        stage.painted()
      }
    }
  })

  it('a pen that does not fit into the part draws nothing', () => {
    const { state, show, frame } = setUp()
    state.region = { ...FRAME, right: 41 }
    show(scene([rect('r', { width: 16, size: [1, 12] })]))
    expect(strokes(frame())).toEqual([])
  })

  it('the whole screen stays with those who have no part, in the same frame', () => {
    const { show, frame, stage, state } = setUp()
    show(scene([text('a', 'mine', 0, 0)]))
    show(scene([text('b', 'theirs', 0, 0)]), 2)
    const { grid } = frame()
    expect([row(grid, 0).slice(0, 7), row(grid, 6).slice(39, 45)]).toEqual(['theirs.', '.mine.'])
    expect(stage.shownIn(2)).toEqual({ left: 0, top: 0, right: 80, bottom: 24 })
    state.region = 'nowhere'
    expect(row(frame(1).grid, 0).slice(0, 7)).toBe('theirs.')
  })
})

describe('REMOTE-42 while the part moves, and while nobody can tell where it is', () => {
  it('the next frame follows, however little time has passed', () => {
    const { stage, state, show, frame } = setUp()
    show(scene([rect('r'), sonar, text('a', 'here', 0, 0)], { opaque: true }))
    frame()
    for (const [index, moved] of [{ left: 0, top: 0, right: 30, bottom: 12 }, { left: 1, top: 0, right: 30, bottom: 12 }, { left: 50, top: 12, right: 80, bottom: 24 }].entries()) {
      state.region = moved
      const shown = frame((index + 1) / 1000)
      expectWithin(shown, stage, moved)
      expect(row(shown.grid, moved.top).slice(moved.left, moved.left + 4)).toBe('here')
      expect(stage.shownIn(1)).toEqual(moved)
    }
  })

  it('nothing of it is there from the very next frame on, whether or not there is a place for a flash', () => {
    for (const mayFlash of [true, false]) {
      const { stage, state, under, show, frame } = setUp(mayFlash)
      show(scene([rect('r', { fill: 1 }), sonar, text('a', 'here', 0, 0)], { opaque: true }))
      frame()
      state.region = 'nowhere'
      const shown = frame(0.001)
      expect(strokes(shown)).toEqual([])
      expect(shown.grid.chars).toEqual(under.chars)
      expect([stage.covered, stage.shownIn(1), stage.isEmpty]).toEqual([[], null, false])
      // Pictures under it would light up like the text.
      frame(1)
      expect(stage.veiled).toEqual(mayFlash ? [] : [FRAME])
    }
  })

  it('costs no frames meanwhile, and is there again as soon as the marks are', () => {
    const { stage, state, show, frame } = setUp()
    show(scene([rect('r', { spin: 90 }), text('a', 'here', 0, 0, { blink: 0.5 })]))
    expect(stage.nextChange(0)).toBe(0)
    frame()
    state.region = 'nowhere'
    const gone = frame(1)
    expect(stage.nextChange(1)).toBe(NEVER)
    expect(frame(2).vectors?.revision).toBe(gone.vectors?.revision)
    state.region = FRAME
    expect(strokes(frame(3)).length).toBeGreaterThan(0)
    expect(stage.nextChange(3)).toBeLessThan(3.1)
  })

  it('SCENE-05 while it stays where it is nothing is drawn anew, though it is told in other words', () => {
    const { stage, state, under, show, frame } = setUp()
    show(scene([rect('r'), text('a', 'here', 0, 0)]))
    const first = frame()
    const [gridRevision, revision] = [first.grid.revision, first.vectors?.revision]
    state.region = { ...FRAME }
    const later = frame(5)
    expect([later.grid.revision, later.vectors?.revision, stage.nextChange(5)]).toEqual([gridRevision, revision, NEVER])
    expect(later.grid).toBe(first.grid)
    expect(under.revision).toBe(0)
  })

  it('NFR-08 what has to stay hidden does so within the part only, also when the program has left', () => {
    const { stage, state, under, show, frame } = setUp(false)
    under.chars.fill('#')
    under.flags.fill(under.flags[0] ?? 0)
    show(scene([], { opaque: true }))
    frame()
    stage.remove('1:hud')
    frame(0.1)
    expect(stage.covered).toEqual([FRAME])
    state.region = { ...FRAME, left: 60 }
    frame(0.2)
    expect([stage.covered, stage.veiled]).toEqual([[{ ...FRAME, left: 60 }], [{ ...FRAME, right: 60 }]])
    // Its client is gone, and nobody knows any more that it had a part.
    state.region = 'everywhere'
    const { grid } = frame(0.3)
    expect([stage.covered, stage.veiled, grid.chars]).toEqual([[], [FRAME], under.chars])
  })
})
