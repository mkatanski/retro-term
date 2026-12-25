import type { ChartElement, CircleElement, DotElement, GaugeElement, PolygonElement, RectElement, Scene, SceneElement, SonarElement, TextElement } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { CellFlag, createCellGrid, type CellGrid } from '../contracts/cell-grid'
import { STROKE_FLOATS } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { createStage, type Stage, type StageFrame, type StageView } from './stage'

const METRICS: GridMetrics = { cols: 80, rows: 24, cellWidth: 10, cellHeight: 20, originX: 30, originY: 40 }
const VIEW: StageView = { metrics: METRICS, scale: 1, still: false, tube: { phosphor: 'p7', effects: 'full' } }
const STILL: StageView = { ...VIEW, still: true }
const FRAME = 1 / 30

const drawn = { blink: 0, light: 1, width: 1.5, spin: 0 }
const dot = (id: string, x: number, y: number, more: Partial<DotElement> = {}): DotElement => ({ type: 'dot', id, ...drawn, at: [x, y], ...more })
const text = (id: string, words: string, x: number, y: number, more: Partial<TextElement> = {}): TextElement =>
  ({ type: 'text', id, blink: 0, at: [x, y], text: words, align: 'left', tone: 'normal', ...more })
const rect = (id: string, more: Partial<RectElement> = {}): RectElement => ({ type: 'rect', id, ...drawn, fill: 0, at: [10, 5], size: [20, 10], ...more })
const sonar = (id: string, more: Partial<SonarElement> = {}): SonarElement => ({
  type: 'sonar', id, blink: 0, center: [40, 12], radius: 8, sweep: 5, rings: [{ at: 0.5, label: '10' }], scale: true,
  echoes: [{ id: 'one', bearing: 90, distance: 0.5, size: 0.5, light: 0.7, label: 'contact 7' }], ...more,
})
const chart = (id: string, more: Partial<ChartElement> = {}): ChartElement =>
  ({ type: 'chart', id, ...drawn, at: [0, 0], size: [40, 10], kind: 'line', values: [1, 2, 3], capacity: 20, min: 0, max: 10, grid: [1, 1], ...more })
const gauge = (id: string, more: Partial<GaugeElement> = {}): GaugeElement =>
  ({ type: 'gauge', id, ...drawn, center: [40, 12], radius: 6, value: 0.2, min: 0, max: 1, ticks: 5, label: 'LOAD', ...more })
const scene = (elements: readonly SceneElement[], more: Partial<Scene> = {}): Scene =>
  ({ id: 'hud', place: 'terminal', area: null, view: null, opaque: false, elements, ...more })

const terminal = (): CellGrid => {
  const grid = createCellGrid(METRICS.cols, METRICS.rows)
  grid.chars.fill('.')
  return grid
}
const row = ({ chars, cols }: CellGrid, index: number): string => chars.slice(index * cols, (index + 1) * cols).map((char) => char || ' ').join('').trimEnd()
const strokes = ({ vectors }: StageFrame): number[][] =>
  Array.from({ length: vectors?.count ?? 0 }, (_, index) => [...(vectors?.strokes ?? []).slice(index * STROKE_FLOATS, index * STROKE_FLOATS + 6)])
const showing = (...scenes: Scene[]): Stage => {
  const stage = createStage()
  scenes.forEach((shown, index) => { stage.show(`${index}:${shown.id}`, shown, 0) })
  return stage
}

describe('SCENE-01 a stage', () => {
  it('gives back the grid of the terminal and no lines while it is empty', () => {
    const stage = createStage()
    const under = terminal()
    expect(stage.isEmpty).toBe(true)
    expect(stage.frame(0, under, VIEW)).toEqual({ grid: under, vectors: null })
    expect(stage.frame(0, under, VIEW).grid).toBe(under)
    expect(stage.nextChange(0)).toBe(Number.POSITIVE_INFINITY)
  })

  it('lays text and lines over the terminal, and leaves its grid alone', () => {
    const stage = showing(scene([text('a', 'ALERT 7', 3, 2, { tone: 'bright' }), dot('b', 40, 12)]))
    const under = terminal()
    const frame = stage.frame(0, under, VIEW)
    expect(stage.isEmpty).toBe(false)
    expect(frame.grid).not.toBe(under)
    expect(row(frame.grid, 2)).toBe(`...ALERT 7${'.'.repeat(70)}`)
    expect((frame.grid.flags[2 * 80 + 3] ?? 0) & CellFlag.Bold).not.toBe(0)
    expect(row(under, 2)).toBe('.'.repeat(80))
    expect(strokes(frame)).toEqual([[430, 280, 430, 280, 1.5, 1]])
  })

  it('takes the grid as it is when there is no text to lay over it', () => {
    const under = terminal()
    expect(showing(scene([dot('b', 40, 12)])).frame(0, under, VIEW).grid).toBe(under)
  })

  it('SCENE-02 hides the text of the terminal under an opaque area, not that of other scenes', () => {
    const stage = showing(scene([text('a', 'first', 5, 5)]), scene([text('b', 'second', 0, 0)], { area: { col: 2, row: 4, cols: 20, rows: 3 }, opaque: true }))
    const { grid } = stage.frame(0, terminal(), VIEW)
    expect(row(grid, 3)).toBe('.'.repeat(80))
    expect(row(grid, 4)).toBe(`..second${' '.repeat(14)}${'.'.repeat(58)}`)
    expect(row(grid, 5)).toBe(`..   first${' '.repeat(12)}${'.'.repeat(58)}`)
  })

  it('SCENE-02 keeps the lines of a scene in its area, and grows them with the monitor', () => {
    const stage = showing(scene([rect('r', { at: [-5, -5], size: [15, 15] }), dot('d', 21, 0)], { area: { col: 10, row: 2, cols: 20, rows: 10 } }))
    const found = strokes(stage.frame(0, terminal(), { ...VIEW, scale: 2 }))
    for (const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, width] of found) {
      expect(Math.min(x0, x1)).toBeGreaterThanOrEqual(130)
      expect(Math.min(y0, y1)).toBeGreaterThanOrEqual(80)
      expect(width).toBe(3)
    }
    expect(found).toHaveLength(2)
  })

  it('draws every kind of element', () => {
    const polygon: PolygonElement = { type: 'polygon', id: 'p', ...drawn, fill: 0.3, points: [[1, 1], [9, 1], [5, 6]] }
    const circle: CircleElement = { type: 'circle', id: 'c', ...drawn, fill: 0.3, center: [20, 5], radius: 3 }
    const each: SceneElement[] = [
      dot('d', 1, 1), rect('r'), polygon, circle, { type: 'line', id: 'l', ...drawn, points: [[0, 0], [5, 5], [9, 2]] },
      { type: 'arc', id: 'a', ...drawn, center: [20, 10], radius: 4, from: 0, to: 90 }, sonar('s'), chart('t'), gauge('g'),
    ]
    for (const element of each) expect(strokes(showing(scene([element])).frame(0, terminal(), VIEW)).length, element.type).toBeGreaterThan(0)
  })

  it('goes on without a scene that is taken away, at once', () => {
    const stage = showing(scene([text('a', 'gone', 0, 0), dot('b', 1, 1)]))
    stage.frame(0, terminal(), VIEW)
    stage.remove('0:hud')
    // Not before it has seen it going: that uncovers what was behind it.
    expect(stage.isEmpty).toBe(false)
    expect(stage.nextChange(1)).toBe(1)
    const under = terminal()
    expect(stage.frame(1, under, VIEW)).toEqual({ grid: under, vectors: null })
    expect(stage.isEmpty).toBe(true)
    expect(stage.nextChange(1)).toBe(Number.POSITIVE_INFINITY)
    stage.remove('nobody')
    expect(stage.nextChange(1)).toBe(Number.POSITIVE_INFINITY)
  })

  it('SCENE-05 changes a scene that is shown, or says why it cannot', () => {
    const stage = showing(scene([dot('a', 1, 1)]))
    stage.frame(0, terminal(), VIEW)
    const update = { id: 'hud', set: [dot('b', 2, 2)], push: [], remove: ['a'] }
    expect(stage.update('0:hud', update, 1)).toBeNull()
    expect(strokes(stage.frame(1, terminal(), VIEW))).toEqual([[50, 80, 50, 80, 1.5, 1]])
    expect(stage.update('0:hud', update, 1)).toBe('There is no element "a" in the scene "hud"')
    expect(stage.update('1:hud', update, 1)).toBe('There is no scene "hud"')
  })
})

describe('SCENE-05 when a stage has a new picture', () => {
  it('is after a call, and never again while nothing moves', () => {
    const stage = showing(scene([text('a', 'still', 0, 0), rect('r'), chart('c')]))
    const under = terminal()
    expect(stage.nextChange(3)).toBe(3)
    const first = stage.frame(3, under, VIEW)
    const [gridRevision, revision] = [first.grid.revision, first.vectors?.revision]
    expect(stage.nextChange(3)).toBe(Number.POSITIVE_INFINITY)
    const later = stage.frame(9, under, VIEW)
    expect(later.vectors?.revision).toBe(revision)
    expect(later.grid).toBe(first.grid)
    expect(later.grid.revision).toBe(gridRevision)
    expect(stage.update('0:hud', { id: 'hud', set: [text('a', 'moved', 0, 0)], push: [], remove: [] }, 9)).toBeNull()
    expect(stage.nextChange(9)).toBe(9)
    expect(row(stage.frame(9, under, VIEW).grid, 0).slice(0, 5)).toBe('moved')
    expect(stage.nextChange(9)).toBe(Number.POSITIVE_INFINITY)
  })

  it('is at most thirty times a second while something moves, however often a frame is asked for', () => {
    const stage = showing(scene([rect('r', { spin: 90 })]))
    const under = terminal()
    const revisions = new Set<number | undefined>()
    for (let index = 0; index < 120; index += 1) revisions.add(stage.frame(index / 120, under, VIEW).vectors?.revision)
    expect(revisions.size).toBeLessThanOrEqual(31)
    expect(revisions.size).toBeGreaterThanOrEqual(29)
    const due = stage.nextChange(119 / 120)
    expect(due).toBeGreaterThan(119 / 120)
    expect(due).toBeLessThanOrEqual(1 + FRAME)
  })

  it('is when the text of the terminal under it changes, though its own lines stay', () => {
    const stage = showing(scene([text('a', 'over', 0, 0), rect('r')]))
    const under = terminal()
    const { grid, vectors } = stage.frame(0, under, VIEW)
    const [before, lines] = [grid.revision, vectors?.revision]
    under.chars[10] = '#'
    under.revision += 1
    const next = stage.frame(0.001, under, VIEW)
    expect(next.grid.revision).toBeGreaterThan(before)
    expect(next.vectors?.revision).toBe(lines)
    expect(row(next.grid, 0).slice(0, 11)).toBe('over......#')
  })

  it('is when the window or the tube changes', () => {
    const stage = showing(scene([dot('a', 1, 1)]))
    const under = terminal()
    stage.frame(0, under, VIEW)
    const wider = stage.frame(0, under, { ...VIEW, metrics: { ...METRICS, cellWidth: 20 } })
    expect(strokes(wider)[0]?.[0]).toBe(50)
    expect(strokes(stage.frame(0, under, { ...VIEW, scale: 2 }))[0]?.[4]).toBe(3)
  })

  it.each([
    ['a chart has taken a new value', chart('x'), 1.5], ['the needle of a gauge has settled', gauge('x'), 3],
  ])('comes to rest after %s', (_, element, seconds) => {
    const stage = showing(scene([element]))
    const under = terminal()
    stage.frame(0, under, VIEW)
    const change = element.type === 'chart' ? { set: [], push: [{ id: 'x', values: [9] }] } : { set: [{ ...element, value: 0.9 }], push: [] }
    expect(stage.update('0:hud', { id: 'hud', remove: [], ...change }, 0)).toBeNull()
    stage.frame(0, under, VIEW)
    expect(stage.nextChange(0)).toBeGreaterThan(0)
    expect(stage.nextChange(0)).toBeLessThanOrEqual(FRAME)
    for (let t = 0; t < seconds; t += FRAME) stage.frame(t, under, VIEW)
    expect(stage.nextChange(seconds)).toBe(Number.POSITIVE_INFINITY)
  })

  it('blinks on its own beat, and only then', () => {
    const stage = showing(scene([dot('a', 1, 1, { blink: 1 }), text('b', 'blink', 0, 5, { blink: 1 }), dot('c', 2, 2)]))
    const under = terminal()
    expect(strokes(stage.frame(0.1, under, VIEW))).toHaveLength(2)
    expect(row(stage.frame(0.1, under, VIEW).grid, 5).slice(0, 5)).toBe('blink')
    expect(stage.nextChange(0.1)).toBe(0.5)
    const dark = stage.frame(0.5, under, VIEW)
    expect(strokes(dark)).toHaveLength(1)
    expect(row(dark.grid, 5).slice(0, 5)).toBe('.....')
    expect(stage.nextChange(0.5)).toBe(1)
  })
})

describe('SCENE-06 a stage where nothing may move', () => {
  it('neither turns, glides, sweeps nor blinks', () => {
    const stage = showing(scene([rect('r', { spin: 90, blink: 1 }), sonar('s'), chart('c'), gauge('g'), text('t', 'steady', 0, 23, { blink: 0.5 })]))
    const under = terminal()
    const first = strokes(stage.frame(0.6, under, STILL))
    expect(stage.nextChange(0.6)).toBe(Number.POSITIVE_INFINITY)
    expect(strokes(stage.frame(7.3, under, STILL))).toEqual(first)
    stage.update('0:hud', { id: 'hud', set: [gauge('g', { value: 1 })], push: [{ id: 'c', values: [9] }], remove: [] }, 8)
    const next = strokes(stage.frame(8, under, STILL))
    expect(next).not.toEqual(first)
    expect(stage.nextChange(8)).toBe(Number.POSITIVE_INFINITY)
    expect(strokes(stage.frame(20, under, STILL))).toEqual(next)
    expect(row(stage.frame(20, under, STILL).grid, 23).slice(0, 6)).toBe('steady')
  })

  it('starts to move when that is allowed again', () => {
    const stage = showing(scene([rect('r', { spin: 90 })]))
    const under = terminal()
    stage.frame(0, under, STILL)
    stage.frame(1, under, VIEW)
    expect(stage.nextChange(1)).toBeLessThanOrEqual(1 + FRAME)
  })
})

describe('SCENE-04 the sonar of a program', () => {
  const turn = (stage: Stage, from: number, to: number, under = terminal()): StageFrame => {
    let frame = stage.frame(from, under, VIEW)
    for (let t = from; t <= to; t += FRAME) {
      frame = stage.frame(t, under, VIEW)
      stage.painted()
    }
    return frame
  }

  it('shows an echo and its label when the beam strikes it, and the numbers of its scale at once', () => {
    const stage = showing(scene([sonar('s')], { opaque: true }))
    const all = ({ grid }: StageFrame): string => Array.from({ length: METRICS.rows }, (_, index) => row(grid, index)).join('\n')
    const early = all(turn(stage, 0, 0.5))
    expect(early).toContain('10')
    expect(early).toContain('270')
    expect(early).not.toContain('contact 7')
    expect(all(turn(stage, 0.5, 2))).toContain('contact 7')
  })

  it('keeps its labels off other texts of the scene and inside its area', () => {
    const words = 'x'.repeat(30)
    const elements = [sonar('s', { center: [15, 8], sweep: 0 }), ...Array.from({ length: 7 }, (_, index) => text(`t${index}`, words, 0, 5 + index))]
    const { grid } = showing(scene(elements, { area: { col: 0, row: 0, cols: 30, rows: 16 }, opaque: true })).frame(0, terminal(), VIEW)
    for (let index = 5; index < 12; index += 1) expect(row(grid, index).slice(0, 30)).toBe(words)
    for (let index = 0; index < 16; index += 1) expect(row(grid, index).slice(30)).toBe('.'.repeat(50))
    expect(Array.from({ length: 5 }, (_, index) => row(grid, index)).join() + Array.from({ length: 4 }, (_, index) => row(grid, 12 + index)).join()).toContain('contact 7')
  })
})

describe('API-08 a stage has an end', () => {
  const plate = (id: string): RectElement => rect(id, { at: [0, 0], size: [80, 24], fill: 0.2 })

  it('leaves out the last elements, whole ones, and always the same', () => {
    const stage = showing(scene(Array.from({ length: 40 }, (_, index) => plate(`p${index}`))), scene([dot('last', 40, 12, { light: 2 })]))
    const under = terminal()
    const count = strokes(stage.frame(0, under, VIEW)).length
    const one = strokes(showing(scene([plate('p')])).frame(0, under, VIEW)).length
    expect(count % one).toBe(0)
    expect(count / one).toBeGreaterThan(3)
    expect(count / one).toBeLessThan(40)
    expect(strokes(stage.frame(0, under, VIEW)).some(([, , , , , light]) => light === 2)).toBe(false)
  })

  it('does not let them come and go with something that blinks before them', () => {
    const filled = Array.from({ length: 40 }, (_, index) => plate(`p${index}`))
    const stage = showing(scene([{ ...plate('blinking'), blink: 1 }, ...filled]))
    const under = terminal()
    const lit = strokes(stage.frame(0, under, VIEW)).length
    const one = strokes(showing(scene([plate('p')])).frame(0, under, VIEW)).length
    expect(strokes(stage.frame(0.5, under, VIEW))).toHaveLength(lit - one)
  })

  it('shows them again when there is room', () => {
    const stage = showing(scene([...Array.from({ length: 40 }, (_, index) => plate(`p${index}`)), dot('last', 40, 12, { light: 2 })]))
    const under = terminal()
    stage.frame(0, under, VIEW)
    stage.update('0:hud', { id: 'hud', set: [], push: [], remove: Array.from({ length: 39 }, (_, index) => `p${index}`) }, 1)
    expect(strokes(stage.frame(1, under, VIEW)).some(([, , , , , light]) => light === 2)).toBe(true)
  })

  it.each<readonly [string, (index: number) => SceneElement, number]>([
    // Of 16 strokes each, so that nothing is left over.
    ['strokes', (index) => ({ type: 'circle', id: `c${index}`, ...drawn, fill: 0, center: [1 + (index % 78), 12], radius: 0.4 }), 1100],
    ['surface', (index) => plate(`p${index}`), 40],
    ['text', (index) => text(`t${index}`, 'x'.repeat(80), 0, index % 23), 100],
  ])('leaves every program its share of %s, however much the others show', (_, make, count) => {
    const greedy = (id: string): Scene => scene(Array.from({ length: count }, (__, index) => make(index)), { id })
    const modest = scene([rect('last', { at: [0, 23], size: [80, 1], fill: 2, light: 2 }), text('word', 'here', 5, 23)], { id: 'modest' })
    const under = terminal()
    const isSeen = (stage: Stage, t: number): boolean => {
      const frame = stage.frame(t, under, VIEW)
      return strokes(frame).filter(([, y = 0, , , , light]) => light === 2 && y > 500).length > 3 && row(frame.grid, 23).includes('here')
    }
    const alone = createStage()
    alone.show('1:a', greedy('a'), 0, 1)
    const most = strokes(alone.frame(0, under, VIEW)).length

    const stage = createStage()
    stage.show('1:a', greedy('a'), 0, 1)
    stage.show('1:b', greedy('b'), 0, 1)
    stage.show('1:c', modest, 0, 1)
    expect(isSeen(stage, 0)).toBe(false)
    stage.remove('1:c')
    stage.show('2:c', modest, 1, 2)
    expect(isSeen(stage, 1)).toBe(true)
    // What the modest one does not need stays with the other.
    expect(strokes(stage.frame(1, under, VIEW)).length).toBeGreaterThan(0.85 * most)
    // Eight are as many as there can be. These are new, and nobody knows yet how much they want.
    for (let other = 3; other <= 8; other += 1) stage.show(`${other}:a`, greedy('a'), 2, other)
    expect(isSeen(stage, 2)).toBe(true)
    // The same when nothing was called and it draws again, and with everybody known.
    expect(isSeen(stage, 3)).toBe(true)
    stage.show('2:c', modest, 4, 2)
    expect(isSeen(stage, 4)).toBe(true)
  })

  it('writes no more text than covers the screen twice', () => {
    const words = Array.from({ length: 100 }, (_, index) => text(`t${index}`, String(index % 10).repeat(80), 0, index % 24))
    const { grid } = showing(scene(words)).frame(0, terminal(), VIEW)
    expect(row(grid, 23)).toBe('7'.repeat(80))
    expect(row(grid, 0)).toBe('4'.repeat(80))
  })
})

describe('NFR-08 a stage cannot flash', () => {
  /** The light of the whole picture, by turns of `on` and `off` at this rate. */
  const lightOver = (on: readonly SceneElement[], hertz: number): number[] => {
    const stage = createStage()
    const under = createCellGrid(METRICS.cols, METRICS.rows)
    return Array.from({ length: 240 }, (_, index) => {
      const t = index / 60
      if (index % Math.round(30 / hertz) === 0) stage.show('k', scene(Math.floor(t * hertz * 2) % 2 === 0 ? on : []), t)
      const { grid, vectors } = stage.frame(t, under, VIEW)
      const lines = strokes({ grid, vectors }).reduce((sum, [x0 = 0, y0 = 0, x1 = 0, y1 = 0, width = 0, light = 0]) => sum + (Math.hypot(x1 - x0, y1 - y0) + width) * width * light, 0)
      const letters = grid.flags.reduce((sum, flags) => sum + ((flags & CellFlag.Inverse) === 0 ? 0 : 200), 0)
      return (lines + letters) / (800 * 480)
    })
  }
  const rises = (light: readonly number[]): number[] => light.flatMap((value, index) => (value > 0.3 && (light[index - 1] ?? 0) <= 0.3 ? [index / 60] : []))
  const mostPerSecond = (times: readonly number[]): number => Math.max(...times.map((time) => times.filter((other) => other >= time && other < time + 1).length))

  it.each([
    ['filled shapes', [rect('r', { at: [0, 0], size: [80, 24], fill: 1 })]],
    ['plates of text', Array.from({ length: 24 }, (_, index) => text(`t${index}`, ' '.repeat(80), 0, index, { tone: 'inverse' }))],
  ])('however fast a program shows and clears %s', (_, elements) => {
    const found = rises(lightOver(elements, 10))
    expect(found.length).toBeGreaterThan(2)
    expect(mostPerSecond(found)).toBeLessThanOrEqual(3)
  })

  it.each([true, false])('when a program takes a scene away and shows it again, whether or not a frame is asked for in between (%s)', (isAsked) => {
    const stage = createStage()
    const under = createCellGrid(METRICS.cols, METRICS.rows)
    const lit: number[] = []
    for (let index = 0; index < 180; index += 1) {
      const t = index / 60
      if (index % 6 === 0) stage.show('k', scene([rect('r', { at: [0, 0], size: [80, 24], fill: 1 })]), t)
      if (index % 6 === 3) stage.remove('k')
      const frame = isAsked || !stage.isEmpty ? stage.frame(t, under, VIEW) : { grid: under, vectors: null }
      lit.push(Math.max(0, ...strokes(frame).map(([, , , , , light = 0]) => light)))
    }
    const found = rises(lit)
    expect(found.length).toBeGreaterThan(2)
    expect(mostPerSecond(found)).toBeLessThanOrEqual(3)
  })

  it('lights up what it held back when it may, without a call', () => {
    const stage = createStage()
    const under = createCellGrid(METRICS.cols, METRICS.rows)
    const bright = scene([rect('r', { at: [0, 0], size: [80, 24], fill: 1 })])
    const light = (t: number): number => Math.max(0, ...strokes(stage.frame(t, under, VIEW)).map(([, , , , , value = 0]) => value))
    stage.show('k', bright, 0)
    expect(light(0)).toBe(1)
    stage.show('k', scene([]), 0.1)
    light(0.1)
    stage.show('k', bright, 0.2)
    expect(light(0.2)).toBeLessThan(0.2)
    const due = stage.nextChange(0.2)
    expect(due).toBeGreaterThan(0.2)
    expect(due).toBeLessThan(1)
    expect(light(due)).toBe(1)
    expect(stage.nextChange(due)).toBe(Number.POSITIVE_INFINITY)
  })
})
