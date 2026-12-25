import { API_LIMITS, type ChartElement, type Position, type Scene, type SceneElement, type SceneUpdate, type SonarElement } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createSeededRandom } from '../app/random'
import { createCellGrid } from '../contracts/cell-grid'
import { STROKE_FLOATS } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { Brush, MOST_STROKES, MOST_WORK } from './brush'
import { createStage, type Stage, type StageFrame, type StageView } from './stage'

const METRICS: GridMetrics = { cols: 60, rows: 20, cellWidth: 10, cellHeight: 20, originX: 30, originY: 40 }

/** Anything the protocol lets through, extremes more often than not. */
function dice(seed: number) {
  const random = createSeededRandom(seed)
  const pick = <T>(first: T, ...others: readonly T[]): T => [first, ...others][Math.floor(random() * (others.length + 1))] ?? first
  const between = (low: number, high: number): number => low + random() * (high - low)
  const far = (): number => pick(between(-5, 65), between(-5, 65), 0, -10_000, 10_000)
  const long = (): number => pick(between(0, 30), between(0, 30), 0, 1e-9, 10_000)
  const position = (): Position => [far(), far()]
  const list = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: Math.floor(count) }, (_, index) => make(index))
  const words = (): string => pick('', 'NODE 4312', '日本日本', '█'.repeat(40), 'a\u0301\u0301b\u202ec', ' '.repeat(256))
  const values = (): number[] => list(pick(0, 1, 7, 1024), () => pick(between(-1, 1), 0, 1e15, -1e15, 1e-300))

  const element = (id: string): SceneElement => {
    const base = { id, blink: pick(0, 0, 0.5, 60) }
    const drawn = { ...base, light: pick(1, 0, 2), width: pick(1.5, 0.5, 16), spin: pick(0, 360, -7) }
    const fill = pick(0, 0.4, 2)
    return pick<() => SceneElement>(
      () => ({ type: 'text', ...base, at: position(), text: words(), align: pick('left', 'center', 'right'), tone: pick('dim', 'normal', 'bright', 'inverse') }),
      () => ({ type: 'line', ...drawn, points: list(between(2, 40), position) }),
      () => ({ type: 'polygon', ...drawn, fill, points: list(between(3, 40), position) }),
      () => ({ type: 'rect', ...drawn, fill, at: position(), size: [long(), long()] }),
      () => ({ type: 'circle', ...drawn, fill, center: position(), radius: long() }),
      () => ({ type: 'arc', ...drawn, center: position(), radius: long(), from: far(), to: far() }),
      () => ({ type: 'dot', ...drawn, at: position() }),
      () => ({
        type: 'sonar', ...base, center: position(), radius: long(), sweep: pick(5, 0, 1, 60), scale: pick(true, false),
        rings: list(between(0, 12), () => ({ at: random(), label: words().slice(0, 8) })),
        echoes: list(between(0, 60), (index) => ({ id: `e${index}`, bearing: far(), distance: random(), size: random(), light: random(), label: words().slice(0, 32) })),
      }),
      () => chart(id),
      () => ({ type: 'gauge', ...drawn, center: position(), radius: long(), value: pick(between(0, 1), 1e15, -1e15), min: 0, max: pick(1, 1e-300, 1e15), ticks: pick(1, 5, 20), label: words().slice(0, 32) }),
    )()
  }
  const chart = (id: string): ChartElement => ({
    type: 'chart', id, blink: 0, light: 1, width: 1.5, spin: pick(0, 90), at: position(), size: [long(), long()], kind: pick('line', 'bars', 'area'),
    values: values(), capacity: pick(2, 60, 1024), min: pick(null, 0, -1e15), max: pick(null, 1, 1e15), grid: pick(null, [0, 0], [40, 40]),
  })
  const scene = (): Scene => ({
    id: 'any', place: 'terminal', opaque: pick(true, false),
    area: pick(null, { col: 10, row: 5, cols: 20, rows: 8 }, { col: -4096, row: -3, cols: 4096, rows: 4096 }, { col: 4096, row: 0, cols: 1, rows: 1 }),
    view: pick(null, null, [100, 60], [1e-300, 1e-300], [10_000, 1e-9]), elements: [chart('c'), ...list(between(1, 30), (index) => element(`#${index}`))],
  })
  const update = (): SceneUpdate => ({ id: 'any', set: list(between(0, 5), (index) => element(`#${index * 3}`)), push: [{ id: 'c', values: values() }], remove: [] })
  return { scene, update, pick }
}

const VIEW: StageView = { metrics: METRICS, scale: 1, still: false, tube: { phosphor: 'p7', effects: 'full' } }
/** What a frame took, in strokes: a clock would tell more of this machine than of the code. */
const workOf = ({ vectors }: StageFrame): number => (vectors instanceof Brush ? vectors.work : Number.NaN)
/** One part more than fits may have been tried. */
const MOST = MOST_WORK * 1.1

const many = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index))
const RINGS = many(12, (index) => ({ at: (index + 1) / 13, label: '' }))
const sonar = (id: string, more: Partial<SonarElement> = {}): SonarElement =>
  ({ type: 'sonar', id, blink: 0, center: [9000, 9000], radius: 5000, sweep: 1, rings: RINGS, scale: true, echoes: [], ...more })
const echoes = (count: number, label: string): SonarElement['echoes'] =>
  many(count, (index) => ({ id: `e${index}`, bearing: (index * 137.5) % 360, distance: (index * 0.618) % 1, size: 0.5, light: 1, label }))
const comb = (id: string, x: number): SceneElement =>
  ({ type: 'polygon', id, blink: 0, light: 1, width: 1, spin: 0, fill: 1, points: many(120, (index): Position => [x + ((index * 37) % 90) / 10, index % 2 === 0 ? 0 : 20]) })
/** Every scene that a program may show, all full of these. */
const full = (make: (id: string) => SceneElement, count: number): Stage => {
  const stage = createStage()
  many(API_LIMITS.scenes, (index) => { stage.show(`s${index}`, { id: `s${index}`, place: 'terminal', area: null, view: null, opaque: false, elements: many(count, (at) => make(`${at}`)) }, 0) })
  return stage
}
const under = createCellGrid(METRICS.cols, METRICS.rows)

describe('NFR-09 the work for a frame has an end', () => {
  it.each<readonly [name: string, make: (id: string) => SceneElement, count: number]>([
    ['sonars off the screen', (id) => sonar(id), 512],
    ['sonars off the screen with labels', (id) => sonar(id, { echoes: echoes(4, 'contact') }), 512],
    ['polygons beside the screen', (id) => comb(id, 70), 34],
    ['dots off the screen', (id) => ({ type: 'dot', id, blink: 0.5, light: 1, width: 1, spin: 0, at: [-5, 5] }), 512],
    ['texts off the screen', (id) => ({ type: 'text', id, blink: 0.5, at: [0, 20], text: 'x'.repeat(60), align: 'left', tone: 'normal' }), 512],
  ])('costs next to nothing, and nothing moves: %s', (_, make, count) => {
    const stage = full(make, count)
    for (const t of [0, 1, 2]) {
      expect(workOf(stage.frame(t, under, VIEW))).toBeLessThanOrEqual(API_LIMITS.scenes * API_LIMITS.elements)
      stage.painted()
      expect(stage.nextChange(t)).toBe(Number.POSITIVE_INFINITY)
    }
  })

  it.each<readonly [name: string, make: (id: string) => SceneElement, count: number]>([
    // Their corners reach the screen, and their circles do not.
    ['sonars around the screen', (id) => sonar(id, { center: [300, 300], radius: 299 }), 512],
    ['small sonars', (id) => sonar(id, { center: [30, 10], radius: 1 }), 512],
    ['labels', (id) => sonar(id, { center: [30, 10], radius: 9, rings: [], scale: false, sweep: 0, echoes: echoes(4, 'x'.repeat(32)) }), 512],
    ['echoes', (id) => sonar(id, { center: [30, 10], radius: 9, echoes: echoes(512, '') }), 4],
    ['values', (id) => ({ type: 'chart', id, blink: 0, light: 1, width: 1, spin: 5, at: [1, 1], size: [1, 1], kind: 'line', values: many(1024, (index) => index % 7), capacity: 1024, min: null, max: null, grid: null }), 16],
    ['polygons', (id) => comb(id, 58), 34],
    ['arcs that go by the screen', (id) => ({ type: 'arc', id, blink: 0, light: 1, width: 1, spin: 9, center: [300, 300], radius: 299, from: 0, to: 90 }), 512],
    ['lines without light', (id) => ({ type: 'circle', id, blink: 0, light: 0, width: 1, spin: 0, fill: 0, center: [30, 10], radius: 9 }), 512],
  ])('stops at a bound, at the first frame and at every other: %s', (_, make, count) => {
    const stage = full(make, count)
    for (let index = 0; index < 40; index += 1) {
      const frame = stage.frame(index / 30, under, VIEW)
      stage.painted()
      expect(workOf(frame)).toBeGreaterThan(0)
      expect(workOf(frame)).toBeLessThanOrEqual(MOST)
    }
  })

  it('counts what draws nothing and takes time all the same', () => {
    const workFor = (element: SceneElement): number => {
      const stage = createStage()
      stage.show('k', { id: 'k', place: 'terminal', area: null, view: null, opaque: false, elements: [element] }, 0)
      return workOf(stage.frame(0, under, VIEW))
    }
    const place = { center: [30, 10], radius: 9, sweep: 0 } as const
    const plain = workFor(sonar('a', { ...place, echoes: [] }))
    // The beam has struck none of them yet.
    const waiting = workFor(sonar('a', { ...place, sweep: 60, echoes: echoes(500, '') })) - workFor(sonar('a', { ...place, sweep: 60 }))
    expect(waiting).toBeGreaterThanOrEqual(500)
    expect(workFor(sonar('a', { ...place, echoes: echoes(48, 'x'.repeat(60)) })) - plain).toBeGreaterThan(48 * 10)
  })

  it('SCENE-05 what turns into the picture moves, also while it cannot be seen', () => {
    const line = (spin: number): Stage => {
      const stage = createStage()
      stage.show('k', { id: 'k', place: 'terminal', area: null, view: null, opaque: false, elements: [{ type: 'line', id: 'l', blink: 0, light: 1, width: 1, spin, points: [[62, -10], [62, 30]] }] }, 0)
      return stage
    }
    const [turning, resting] = [line(90), line(0)]
    expect([turning.frame(0, under, VIEW).vectors?.count, resting.frame(0, under, VIEW).vectors?.count]).toEqual([0, 0])
    expect([turning.nextChange(0), resting.nextChange(0)]).toEqual([expect.closeTo(1 / 30, 2), Number.POSITIVE_INFINITY])
    expect(turning.frame(1, under, VIEW).vectors?.count).toBe(1)
  })
})

describe('API-08 a stage', () => {
  it.each(Array.from({ length: 40 }, (_, index) => index))('NFR-09 takes anything that the protocol lets through (%i)', (seed) => {
    const { scene, update, pick } = dice(seed)
    const stage = createStage()
    const under = createCellGrid(METRICS.cols, METRICS.rows)
    under.chars.fill('.')
    const shown = scene()
    stage.show('any', shown, 0)
    for (let index = 0; index < 12; index += 1) {
      const t = index * pick(0.02, 0.3)
      if (index % 4 === 3) expect(stage.update('any', update(), t)).toBeNull()
      const view: StageView = { metrics: METRICS, scale: 1, still: index > 9, tube: { phosphor: 'p7', effects: 'full' } }
      const { grid, vectors } = stage.frame(t, under, view)
      stage.painted()
      expect(vectors?.count).toBeLessThanOrEqual(MOST_STROKES)
      expect(workOf({ grid, vectors })).toBeLessThanOrEqual(MOST)
      const numbers = vectors?.strokes.subarray(0, vectors.count * STROKE_FLOATS) ?? []
      expect(numbers.every(Number.isFinite)).toBe(true)
      expect(numbers.every((value) => value >= 0 && value <= 1000)).toBe(true)
      expect(Number.isNaN(stage.nextChange(t))).toBe(false)
      if (shown.area?.col === 10) {
        const beside = grid.chars.filter((_, cell) => cell % 60 < 10 || cell % 60 >= 30 || Math.floor(cell / 60) < 5 || Math.floor(cell / 60) >= 13)
        expect(beside.every((char) => char === '.')).toBe(true)
      }
    }
  })
})
