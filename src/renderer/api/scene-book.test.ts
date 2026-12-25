import { readFileSync } from 'node:fs'
import { API_LIMITS, type SceneElement, type ScenePlace } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createCellGrid } from '../contracts/cell-grid'
import { STROKE_FLOATS } from '../contracts/pictures'
import { createStage } from '../scene'
import { MOST_COVER, MOST_STROKES } from '../scene/brush'
import { MOST_LABELS } from '../scene/sonar/sonar'
import { MOST_TEXT } from '../scene/stage'
import { createSceneBook } from './scene-book'
import { chart, createFakeStage, dot, line, scene, sonar, update, type FakeStage } from './testing'

function setup(refusal?: string) {
  const stages: FakeStage[] = []
  const book = createSceneBook(() => {
    const stage = createFakeStage(refusal === undefined ? {} : { refusal })
    stages.push(stage)
    return stage
  })
  const at = (place: ScenePlace): FakeStage | undefined => stages[place === 'terminal' ? 0 : 1]
  return { book, at }
}

describe('createSceneBook', () => {
  it('SCENE-03 a scene belongs to its client: two may use the same name', () => {
    const { book, at } = setup()
    expect(book.show(1, scene('hud'), 0)).toBeNull()
    expect(book.show(2, scene('hud'), 0)).toBeNull()
    expect(at('terminal')?.keys).toHaveLength(2)
    book.remove(1, 'hud')
    expect(book.list).toEqual([{ id: 'hud', place: 'terminal', elements: 1 }])
    expect(at('terminal')?.keys).toHaveLength(1)
  })

  it('SCENE-03 all scenes of a client go with it', () => {
    const { book, at } = setup()
    book.show(1, scene('a'), 0)
    book.show(1, scene('b', { place: 'idle' }), 0)
    book.show(2, scene('c'), 0)
    book.release(1)
    expect(book.list).toEqual([{ id: 'c', place: 'terminal', elements: 1 }])
    expect(book.stage('idle')).toBeNull()
    expect(at('idle')?.keys).toEqual([])
  })

  it('SCENE-02 a scene can move to the other place', () => {
    const { book, at } = setup()
    book.show(1, scene('a'), 0)
    book.show(1, scene('a', { place: 'idle' }), 0)
    expect([at('terminal')?.keys.length, at('idle')?.keys.length]).toEqual([0, 1])
    expect([book.stage('terminal'), book.stage('idle')]).toEqual([null, at('idle')])
  })

  it('counts elements as they come, go and are replaced', () => {
    const { book } = setup()
    book.show(1, scene('a', { elements: [dot('x'), dot('y')] }), 0)
    expect(book.update(1, update('a', { set: [dot('y'), dot('z')], remove: ['x'] }), 0)).toBeNull()
    expect(book.list).toEqual([{ id: 'a', place: 'terminal', elements: 2 }])
  })

  it('says so when there is no such scene, and passes on why the stage refuses', () => {
    expect(setup().book.update(1, update('a'), 0)).toBe('There is no scene "a"')
    expect(setup().book.remove(1, 'a')).toBeUndefined()
    const { book } = setup('No chart "x"')
    book.show(1, scene('a'), 0)
    expect(book.update(1, update('a', { set: [dot('x')] }), 0)).toBe('No chart "x"')
    expect(book.list).toEqual([{ id: 'a', place: 'terminal', elements: 1 }])
  })

  it('API-08 refuses more scenes, elements, points, echoes and values than there may be, and changes nothing then', () => {
    const book = createSceneBook(createStage)
    for (let index = 0; index < API_LIMITS.scenes; index += 1) expect(book.show(1, scene(`s${index}`), 0)).toBeNull()
    expect(book.show(1, scene('one more'), 0)).toMatch(/at most 8 scenes/)
    expect(book.show(1, scene('s0'), 0)).toBeNull()
    expect(book.show(2, scene('of another'), 0)).toBeNull()

    const many = Array.from({ length: API_LIMITS.elements }, (_, index) => dot(`d${index}`))
    expect(book.update(1, update('s1', { set: many }), 0)).toMatch(/at most 512 elements/)
    expect(book.list[1]).toMatchObject({ id: 's1', elements: 1 })
    expect(book.update(1, update('s1', { set: many, remove: ['#0'] }), 0)).toBeNull()
    expect(book.list[1]).toMatchObject({ id: 's1', elements: 512 })

    const tooMuch: readonly (readonly [readonly SceneElement[], RegExp])[] = [
      [[...many, dot('last')], /at most 512 elements/],
      [[line('l', API_LIMITS.points), line('m', 2)], /at most 4096 points/],
      [Array.from({ length: 5 }, (_, index) => sonar(`s${index}`, API_LIMITS.echoes)), /at most 2048 echoes/],
      [Array.from({ length: 17 }, (_, index) => chart(`c${index}`, API_LIMITS.values)), /at most 16384 values/],
    ]
    for (const [elements, words] of tooMuch) {
      expect(book.show(1, scene('s2', { elements }), 0)).toMatch(words)
      expect(book.update(1, update('s3', { set: elements }), 0)).toMatch(words)
    }
    expect(book.list[2]).toMatchObject({ id: 's2', elements: 1 })
  })
})

it('API-08 a program that shows too much takes nothing from the others', () => {
  const book = createSceneBook(createStage)
  const METRICS = { cols: 80, rows: 24, cellWidth: 10, cellHeight: 20, originX: 0, originY: 0 }
  const plate = (id: string): SceneElement => ({ type: 'rect', id, blink: 0, light: 0, width: 1, spin: 0, fill: 0.1, at: [0, 0], size: [80, 24] })
  book.show(1, scene('a', { elements: Array.from({ length: 40 }, (_, index) => plate(`p${index}`)) }), 0)
  book.show(2, scene('b', { elements: [{ type: 'dot', id: 'd', blink: 0, light: 2, width: 1, spin: 0, at: [1, 1] }] }), 0)
  const vectors = book.stage('terminal')?.frame(0, createCellGrid(80, 24), { metrics: METRICS, scale: 1, still: false, tube: { phosphor: 'p7', effects: 'full' } }).vectors
  expect(Array.from({ length: vectors?.count ?? 0 }, (_, index) => vectors?.strokes[index * STROKE_FLOATS + 5])).toContain(2)
})

it('API-09 docs/api.md tells the limits of a whole scene', () => {
  const words = readFileSync('docs/api.md', 'utf8').replaceAll(/\s+/g, ' ')
  const refusals = [Array.from({ length: 5 }, (_, index) => sonar(`s${index}`, API_LIMITS.echoes)), Array.from({ length: 17 }, (_, index) => chart(`c${index}`, API_LIMITS.values))]
    .map((elements) => createSceneBook(createStage).show(1, scene('s', { elements }), 0) ?? '')
  for (const refusal of refusals) expect(words).toContain(/at most \d+ \w+/.exec(refusal)?.[0])
})

it('API-09 docs/api.md tells what one picture holds, and who gets how much of it', () => {
  const words = readFileSync('docs/api.md', 'utf8').replaceAll(/\s+/g, ' ')
  for (const limit of [`${MOST_STROKES} strokes`, `${MOST_COVER} times over`, `${MOST_TEXT} times over`, `${MOST_LABELS} labels`]) expect(words).toContain(limit)
  expect(words).toContain('an even share')
})

it('NFR-08 what changes while nobody sees the terminal is part of the change of the screen', () => {
  const { book, at } = setup()
  // A program begins where the user is: its first scene has to have a place of its own.
  book.look(true, 0)
  book.look(false, 1)
  book.look(false, 2)
  expect(at('terminal')?.log).toEqual([])
  book.look(true, 3)
  book.look(true, 4)
  expect(at('terminal')?.log).toEqual(['reset 3'])
  expect(at('idle')?.log).toEqual([])
})
