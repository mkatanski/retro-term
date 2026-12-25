import { describe, expect, it } from 'vitest'
import { API_LIMITS } from './limits'
import { isApiMethod, parseCall, parseGreeting, type API_METHODS } from './parse-call'
import type { ApiCall } from './protocol'

const ok = (method: (typeof API_METHODS)[number], params?: unknown): ApiCall => {
  const parsed = parseCall(method, params)
  if ('problem' in parsed) throw new Error(parsed.problem)
  return parsed.value
}
const problem = (method: (typeof API_METHODS)[number], params?: unknown): string => {
  const parsed = parseCall(method, params)
  return 'problem' in parsed ? parsed.problem : ''
}

describe('API-03 what a program asks for is checked before anything happens', () => {
  it('knows its methods and no others', () => {
    expect(isApiMethod('scene.show')).toBe(true)
    for (const other of ['hello', 'eval', 'toString', '', 7, null]) expect(isApiMethod(other)).toBe(false)
  })

  it('takes a greeting', () => {
    expect(parseGreeting({ token: 't', name: 'game', protocol: 1 })).toEqual({ value: { token: 't', name: 'game', keep: false } })
    expect(parseGreeting({ name: 'game' })).toEqual({ problem: 'token must be a text' })
    expect(parseGreeting(['t'])).toEqual({ problem: 'The parameters must be an object' })
  })

  it('takes values to hold and null to give them back, and names what is wrong', () => {
    expect(ok('monitor.set', { phosphor: 'green', brightness: 0.4, load: null })).toEqual({ method: 'monitor.set', values: { phosphor: 'green', brightness: 0.4, load: null } })
    expect(problem('monitor.set', { brightness: 3 })).toBe('brightness must be a number from 0 to 1')
    expect(problem('monitor.set', { brightness: Number.NaN })).toBe('brightness must be a number from 0 to 1')
    expect(problem('monitor.set', { phosphor: 'red' })).toBe('phosphor must be one of color, ice, green, amber, p7')
    expect(problem('monitor.set', { brighntess: 1 })).toBe('brighntess is not known here')
  })

  it('NFR-09 gives no way to the sound switch, the shell, the clipboard or a stored setting', () => {
    for (const key of ['sound', 'volume', 'shell', 'api', 'shortcuts', 'buttons', 'clipboardWrite', 'confirmClose']) {
      expect(problem('monitor.set', { [key]: true })).toBe(`${key} is not known here`)
    }
  })

  it('takes keys by number', () => {
    expect(ok('keys.set', { 1: { legend: 'SCAN', light: 1 }, 3: null })).toEqual({ method: 'keys.set', keys: { 1: { legend: 'SCAN', light: 1 }, 3: null } })
    expect(problem('keys.set', { 6: {} })).toBe('6 is not known here')
    expect(problem('keys.set', { 2: { legend: 'TOO LONG' } })).toBe('2.legend must be a text of at most 6 characters')
  })

  it('takes a line for the OSD, as a bar or in words, without control characters', () => {
    expect(ok('osd.show', { label: 'TRACE', value: 40 })).toEqual({ method: 'osd.show', label: 'TRACE', value: 40 })
    expect(ok('osd.show', { label: 'A\x1b[2JB' })).toEqual({ method: 'osd.show', label: 'A[2JB', value: '' })
    expect(problem('osd.show', { label: '\n' })).toBe('label must be a text that is not empty')
  })

  it('takes the calls without parameters', () => {
    expect(ok('release')).toEqual({ method: 'release' })
    expect(ok('monitor.get', {})).toEqual({ method: 'monitor.get' })
    expect(ok('scene.remove')).toEqual({ method: 'scene.remove', id: null })
    expect(problem('release', { all: true })).toBe('all is not known here')
  })
})

describe('SCENE-01 scenes', () => {
  it('fills in everything that was left out', () => {
    expect(ok('scene.show', { id: 'hud', elements: [{ type: 'circle', center: [5, 5], radius: 2 }, { type: 'text', at: [0, 0], text: 'HI' }] })).toEqual({
      method: 'scene.show',
      scene: {
        id: 'hud', place: 'terminal', area: null, view: null, opaque: false,
        elements: [
          { type: 'circle', id: '#0', blink: 0, light: 1, width: 1.5, spin: 0, center: [5, 5], radius: 2, fill: 0 },
          { type: 'text', id: '#1', blink: 0, at: [0, 0], text: 'HI', align: 'left', tone: 'normal' },
        ],
      },
    })
  })

  it('takes a sonar, a chart and a gauge', () => {
    const elements = [
      { type: 'sonar', id: 's', center: [10, 10], radius: 8, rings: [{ at: 0.5, label: '50' }], echoes: [{ id: 'a', bearing: 90, distance: 0.5, label: 'NODE' }] },
      { type: 'chart', id: 'c', at: [0, 0], size: [20, 5], values: [1, 2, 3], capacity: 30, min: 0 },
      { type: 'gauge', id: 'g', center: [3, 3], radius: 2, value: 40, max: 100 },
    ]
    const call = ok('scene.show', { id: 'x', place: 'idle', view: [100, 50], elements })
    expect(call).toMatchObject({ scene: { place: 'idle', view: [100, 50], elements: [
      { sweep: 5, scale: true, echoes: [{ id: 'a', size: 0.3, light: 0.5 }] },
      { kind: 'line', capacity: 30, min: 0, max: null, grid: [0, 0] },
      { min: 0, max: 100, ticks: 5, label: '' },
    ] } })
  })

  it('says where a mistake is', () => {
    expect(problem('scene.show', { id: 'x', elements: [{ type: 'line', points: [[0, 0]] }] })).toBe('elements[0].points must be a list of at least 2 positions')
    expect(problem('scene.show', { id: 'x', elements: [{ type: 'line', points: [[0, 0], [1]] }] })).toBe('elements[0].points[1] must be a list of two numbers')
    expect(problem('scene.show', { id: 'x', elements: [{ type: 'cube' }] })).toMatch(/^elements\[0\]\.type must be one of text, line/)
    expect(problem('scene.show', { id: 'x', elements: [{}] })).toMatch(/^elements\[0\] must be an object with a type/)
    expect(problem('scene.show', { id: 'x', elements: [{ type: 'dot', id: 'a', at: [0, 0] }, { type: 'dot', id: 'a', at: [1, 0] }] })).toBe('elements must be a list in which every id is there once')
    expect(problem('scene.show', { elements: [] })).toBe('id must be a text')
  })

  it('NFR-08 lets nothing blink or turn faster than is safe', () => {
    const show = (element: object): string => problem('scene.show', { id: 'x', elements: [element] })
    expect(show({ type: 'dot', at: [0, 0], blink: 0.1 })).toBe('elements[0].blink must be a number from 0.5 to 60')
    expect(show({ type: 'dot', at: [0, 0], blink: 0 })).toBe('')
    expect(show({ type: 'sonar', center: [0, 0], radius: 5, sweep: 0.2 })).toBe('elements[0].sweep must be a number from 1 to 60')
  })

  it('NFR-09 is bounded', () => {
    const dot = { type: 'dot', at: [0, 0] }
    const line = (count: number): object => ({ type: 'line', points: Array.from({ length: count }, () => [0, 0]) })
    expect(problem('scene.show', { id: 'x', elements: Array.from({ length: API_LIMITS.elements + 1 }, () => dot) })).toBe('elements must be a list of at most 512')
    expect(problem('scene.show', { id: 'x', elements: [line(3000), line(3000)] })).toBe('elements must be a list with at most 4096 points in all its lines and polygons')
    expect(problem('scene.show', { id: 'x', elements: [{ type: 'text', at: [0, 0], text: 'x'.repeat(300) }] })).toBe('elements[0].text must be a text of at most 256 characters')
  })

  it('takes changes to a scene', () => {
    expect(ok('scene.update', { id: 'x', push: { c: [4, 5] }, remove: ['old'], set: [{ type: 'dot', id: 'd', at: [1, 1] }] })).toEqual({
      method: 'scene.update',
      update: {
        id: 'x', push: [{ id: 'c', values: [4, 5] }], remove: ['old'],
        set: [{ type: 'dot', id: 'd', blink: 0, light: 1, width: 3, spin: 0, at: [1, 1] }],
      },
    })
    expect(problem('scene.update', { id: 'x', set: [{ type: 'dot', at: [1, 1] }] })).toBe('set[0] must be an element with an id')
  })
})
