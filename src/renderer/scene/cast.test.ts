import { API_LIMITS, type ChartElement, type DotElement, type LineElement, type SceneElement, type SceneUpdate, type SonarElement, type TextElement } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { createCast, MOST_ECHOES, MOST_VALUES, type Cast } from './cast'

const drawn = { blink: 0, light: 1, width: 1.5, spin: 0 }
const dot = (id: string, x = 0): DotElement => ({ type: 'dot', id, ...drawn, at: [x, 0] })
const text = (id: string, words = id): TextElement => ({ type: 'text', id, blink: 0, at: [0, 0], text: words, align: 'left', tone: 'normal' })
const line = (id: string, points: number): LineElement => ({ type: 'line', id, ...drawn, points: Array.from({ length: points }, () => [0, 0]) })
const chart = (id: string, values: readonly number[] = [], capacity = 60): ChartElement =>
  ({ type: 'chart', id, ...drawn, at: [0, 0], size: [1, 1], kind: 'line', values, capacity, min: null, max: null, grid: null })
const sonar = (id: string, echoes: number): SonarElement => ({
  type: 'sonar', id, blink: 0, center: [0, 0], radius: 1, sweep: 5, rings: [], scale: true,
  echoes: Array.from({ length: echoes }, (_, index) => ({ id: String(index), bearing: 0, distance: 0, size: 0, light: 1, label: '' })),
})
const update = (changes: Partial<SceneUpdate>): SceneUpdate => ({ id: 'hud', set: [], push: [], remove: [], ...changes })
const cast = (...elements: SceneElement[]): Cast => {
  const made = createCast()
  made.show(elements, 0)
  return made
}
const ids = ({ parts }: Cast): string[] => parts.map(({ element }) => element.id)

describe('SCENE-05 the elements of a scene', () => {
  it('are replaced in place, or come in at the end, in front of the others', () => {
    const made = cast(dot('a'), dot('b'), dot('c'))
    expect(made.update(update({ set: [dot('b', 7), dot('d')] }), 1)).toBeNull()
    expect(ids(made)).toEqual(['a', 'b', 'c', 'd'])
    expect(made.parts[1]?.element).toEqual(dot('b', 7))
  })

  it('leave when they are told to, before others come', () => {
    const made = cast(dot('a'), dot('b'))
    expect(made.update(update({ remove: ['a', 'a'], set: [dot('a', 1)] }), 1)).toBeNull()
    expect(ids(made)).toEqual(['b', 'a'])
  })

  it('keep what moves in them when a scene is shown again, by id and type', () => {
    const made = cast(chart('load', [1]), dot('x'), text('y'))
    const [before, , words] = made.parts
    made.show([text('y', 'new'), chart('load', [2]), text('x')], 5)
    expect(ids(made)).toEqual(['y', 'load', 'x'])
    expect(made.parts[1]).toBe(before)
    expect(made.parts[0]).toBe(words)
    expect(made.parts[2]?.element.type).toBe('text')
  })

  it('take values when they are charts, new ones too', () => {
    const made = cast(chart('load'), dot('x'))
    expect(made.update(update({ set: [chart('net')], push: [{ id: 'net', values: [1] }, { id: 'load', values: [2, 3] }] }), 1)).toBeNull()
    expect(made.update(update({ push: [{ id: 'x', values: [1] }] }), 1)).toBe('"x" is a dot, and only a chart takes values')
    expect(made.update(update({ push: [{ id: 'y', values: [1] }] }), 1)).toBe('There is no element "y" in the scene "hud"')
  })

  it('stay as they are when a part of an update cannot be done', () => {
    const made = cast(dot('a'), dot('b'))
    const before = [...made.parts]
    expect(made.update(update({ remove: ['nobody'], set: [dot('b', 9)] }), 1)).toBe('There is no element "nobody" in the scene "hud"')
    expect(made.update(update({ remove: ['a'], set: [dot('b', 9)], push: [{ id: 'a', values: [1] }] }), 1)).toBe('There is no element "a" in the scene "hud"')
    expect(made.parts).toEqual(before)
    expect(made.parts[1]?.element).toEqual(dot('b'))
  })
})

describe('API-08 a scene cannot grow without end', () => {
  const many = (count: number, from = 0): DotElement[] => Array.from({ length: count }, (_, index) => dot(`d${index + from}`))

  it('has so many elements', () => {
    const made = cast(...many(API_LIMITS.elements))
    expect(made.update(update({ set: [dot('one more')] }), 1)).toBe(`A scene has at most ${API_LIMITS.elements} elements`)
    expect(made.update(update({ remove: ['d0'], set: [dot('one more')] }), 1)).toBeNull()
    expect(made.parts).toHaveLength(API_LIMITS.elements)
  })

  it('has so many points, echoes and values in all its elements together', () => {
    const points = cast(line('a', 3000))
    expect(points.update(update({ set: [line('b', 1097)] }), 1)).toBe(`A scene has at most ${API_LIMITS.points} points in all its lines and polygons`)
    expect(points.update(update({ set: [line('a', 3001), line('b', 1095)] }), 1)).toBeNull()
    const echoes = cast(...Array.from({ length: MOST_ECHOES / 512 }, (_, index) => sonar(`s${index}`, 512)))
    expect(echoes.update(update({ set: [sonar('t', 1)] }), 1)).toBe(`A scene has at most ${MOST_ECHOES} echoes in all its sonars`)
    const values = cast(...Array.from({ length: MOST_VALUES / 1024 }, (_, index) => chart(`c${index}`, [], 1024)))
    expect(values.update(update({ set: [chart('t', [], 2)] }), 1)).toBe(`A scene has room for at most ${MOST_VALUES} values in all its charts`)
  })

  it('shows what fits of a scene that is too large, from the start of its list', () => {
    const made = cast(line('a', 4000), dot('b'), line('c', 97), dot('d'))
    expect(ids(made)).toEqual(['a', 'b'])
  })
})
