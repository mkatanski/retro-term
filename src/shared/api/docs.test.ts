import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BUTTON_COUNT } from '../buttons'
import {
  API_EFFECTS, API_ERRORS, API_LAMPS, API_LIMITS, API_METHODS, API_PROTOCOL, API_SOCKET_VARIABLE, API_SOUNDS, API_TOKEN_VARIABLE, isApiMethod,
  MARK, MARK_DIGITS, MARK_SIGNS, MONITOR_KEYS, parseCall, parseGreeting, type ApiEvent, type ElementType, type MonitorState, type Parsed,
} from './index'

const DOCUMENT = readFileSync(resolve('docs/api.md'), 'utf8')

/** The text under each heading, up to the next heading of any level. */
const SECTIONS = new Map([...DOCUMENT.matchAll(/^#{2,4} (.+)\n([\s\S]*?)(?=^#{1,4} |(?![\s\S]))/gm)].map(([, title = '', body = '']) => [title.replaceAll('`', ''), body]))
const section = (title: string): string => SECTIONS.get(title) ?? expect.fail(`docs/api.md has no heading "${title}"`)

interface Row {
  readonly names: readonly string[]
  readonly cells: Readonly<Record<string, string>>
}

/** All rows of the tables of a section. The first cell names one or more things in code quotes. */
function rowsOf(title: string): Row[] {
  const tables = section(title).match(/(?:^\|.*\|\n)+/gm) ?? []
  return tables.flatMap((table) => {
    const [head = [], , ...rows] = table.trimEnd().split('\n').map((line) => line.slice(1, -1).split('|').map((cell) => cell.trim()))
    return rows.map((row) => ({
      names: [...(row[0] ?? '').matchAll(/`([^`]+)`/g)].map(([, name = '']) => name),
      cells: Object.fromEntries(head.map((name, index) => [name, row[index] ?? ''])),
    }))
  })
}

const isTaken = (parsed: Parsed<unknown>): boolean => 'value' in parsed
/** Follows names and places in lists. */
const dig = (value: unknown, path: readonly (string | number)[]): unknown =>
  path.reduce<unknown>((inner, name) => (typeof inner === 'object' && inner !== null ? (inner as Readonly<Record<string | number, unknown>>)[name] : undefined), value)

/** Whether the parser takes what a row says, refuses what lies just beyond, and has the same default. `parse` puts the value into its place; undefined leaves it out. */
function checkRow({ cells: { Type: type = '', Default: fallback } }: Row, parse: (value: unknown) => Parsed<unknown>, path: readonly (string | number)[]): void {
  const takes = (value: unknown, is: boolean): void => { expect(isTaken(parse(value)), `${path.join('.')} = ${JSON.stringify(value)?.slice(0, 80) ?? 'nothing'}`).toBe(is) }
  const range = /(-?[\d.]+)\.\.(-?[\d.]+)/.exec(type)
  if (range !== null) {
    const [low, high] = [Number(range[1]), Number(range[2])]
    const step = type.startsWith('whole') || high > 1e6 ? 1 : 0.01
    for (const value of [low, high]) takes(value, true)
    for (const value of [low - step, high + step]) takes(value, type.startsWith('0 or') && value === 0)
    if (type.startsWith('0 or')) takes(0, true)
    if (type.startsWith('whole')) takes(low + 0.5, false)
  }
  const words = [...type.matchAll(/`([^`]+)`/g)].map(([, word = '']) => JSON.parse(word) as unknown)
  for (const word of words) takes(word, true)
  if (words.length > 1) takes('nonsense', false)
  const length = /text, up to (\d+)/.exec(type)
  if (length !== null) {
    takes('x'.repeat(Number(length[1])), true)
    takes('x'.repeat(Number(length[1]) + 1), false)
  }
  if (fallback === 'required') takes(undefined, false)
  else if (fallback !== undefined) {
    const parsed = parse(undefined)
    expect(dig(parsed, ['value', ...path]), `${path.join('.')} without a value`).toEqual(JSON.parse(fallback.replaceAll('`', '')))
  }
}

/** With a value for `name`, or without it. */
const put = (rest: object, name: string, value: unknown): object => {
  const others = Object.fromEntries(Object.entries(rest).filter(([key]) => key !== name))
  return value === undefined ? others : { ...others, [name]: value }
}

/** The least each element needs. */
const ELEMENTS: Readonly<Record<ElementType, object>> = {
  text: { at: [0, 0], text: 'x' },
  line: { points: [[0, 0], [1, 1]] },
  polygon: { points: [[0, 0], [1, 1], [1, 0]] },
  rect: { at: [0, 0], size: [1, 1] },
  circle: { center: [0, 0], radius: 1 },
  arc: { center: [0, 0], radius: 1, from: 0, to: 90 },
  dot: { at: [0, 0] },
  sonar: { center: [0, 0], radius: 1 },
  chart: { at: [0, 0], size: [1, 1] },
  gauge: { center: [0, 0], radius: 1, value: 0.5, min: 0, max: 1 },
}
const show = (element: object): Parsed<unknown> => parseCall('scene.show', { id: 'x', elements: [element] })
const ELEMENT = ['scene', 'elements', 0]
const namesOf = (rows: readonly Row[]): string[] => rows.flatMap(({ names }) => names)

describe('API-09 docs/api.md', () => {
  it('has every method, with its fields', () => {
    for (const method of ['hello', ...API_METHODS]) section(method)
    for (const { names, cells: { Default = '', ...cells } } of rowsOf('hello')) {
      // The version of the client is checked, but nobody needs it yet.
      const row = { names, cells: names[0] === 'protocol' ? cells : { ...cells, Default } }
      checkRow(row, (value) => parseGreeting(put({ token: 'x' }, names[0] ?? '', value)), names)
    }
    for (const [method, rest, place] of [
      ['osd.show', { label: 'x' }, []], ['scene.update', { id: 'x' }, ['update']], ['scene.remove', {}, []], ['idle.set', { on: true }, []],
    ] as const) for (const row of rowsOf(method)) checkRow(row, (value) => parseCall(method, put(rest, row.names[0] ?? '', value)), [...place, ...row.names])
    for (const method of ['effect.play', 'sound.play'] as const) for (const row of rowsOf(method)) checkRow(row, (value) => parseCall(method, put({}, 'name', value)), row.names)
    for (const row of rowsOf('keys.set')) checkRow(row, (value) => parseCall('keys.set', { 1: put({}, row.names[0] ?? '', value) }), ['keys', 1, ...row.names])
    expect(section('keys.set')).toContain(`\`${BUTTON_COUNT}\` from the left`)
    expect(namesOf(rowsOf('scene.update')).sort()).toEqual(['id', 'push', 'remove', 'set'])
  })

  it('REMOTE-42 has the part of a program, and every sign of its marks', () => {
    const least = { marks: '0123456789abcdef', cols: 1, rows: 1 }
    const parse = (part: object): Parsed<unknown> => parseCall('part.set', part)
    expect(namesOf(rowsOf('part.set'))).toEqual(Object.keys(dig(parse(least), ['value', 'part']) ?? {}))
    for (const row of rowsOf('part.set')) checkRow(row, (value) => parse(put(least, row.names[0] ?? '', value)), ['part', ...row.names])
    expect(rowsOf('part.set')[0]?.cells.Type).toBe(`${2 * MARK_DIGITS} hexadecimal digits`)
    for (const marks of ['0123456789abcde', '0123456789abcdef0', '0123456789ABCDEF', 1]) expect(isTaken(parse({ ...least, marks }))).toBe(false)

    const codeOf = (sign: string): string => `U+${sign.codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0') ?? ''}`
    expect(section('The marks')).toContain(`${codeOf(MARK)}, followed by ${MARK_DIGITS} of the signs`)
    expect(rowsOf('The marks').map(({ names, cells: { Sign } }) => [...names, Sign])).toEqual(MARK_SIGNS.map((sign, digit) => [digit.toString(16), codeOf(sign)]))
    // The example says which half goes where.
    const [, example = ''] = /"marks":"([0-9a-f]+)"/.exec(section('part.set')) ?? []
    expect(section('The marks').replaceAll('\n', ' ')).toContain(`the first cell has \`${example.slice(0, MARK_DIGITS)}\` and the last one \`${example.slice(MARK_DIGITS)}\``)
  })

  it('has every value and lamp, with what it can be', () => {
    expect(namesOf(rowsOf('monitor.set'))).toEqual(MONITOR_KEYS)
    expect(namesOf(rowsOf('lamps.set'))).toEqual(API_LAMPS)
    for (const method of ['monitor.set', 'lamps.set'] as const) for (const row of rowsOf(method)) {
      checkRow(row, (value) => parseCall(method, put({}, row.names[0] ?? '', value)), row.names)
      expect(isTaken(parseCall(method, { [row.names[0] ?? '']: null }))).toBe(true)
    }
  })

  it('has every effect, sound and field of the state', () => {
    for (const name of API_EFFECTS) expect(section('effect.play')).toContain(`- \`${name}\`: `)
    for (const name of API_SOUNDS) expect(section('sound.play')).toContain(`\`"${name}"\``)
    const fields: Readonly<Record<keyof MonitorState, true>> = { channel: true, shown: true, cols: true, rows: true, cell: true, idle: true, reducedMotion: true, sound: true, values: true }
    expect(namesOf(rowsOf('monitor.get'))).toEqual(Object.keys(fields))
  })

  it('has every field of a scene', () => {
    for (const row of rowsOf('Scenes')) checkRow(row, (value) => parseCall('scene.show', put({ id: 'x' }, row.names[0] ?? '', value)), ['scene', ...row.names])
    for (const row of rowsOf('Area')) checkRow(row, (value) => parseCall('scene.show', { id: 'x', area: put({ col: 0, row: 0, cols: 1, rows: 1 }, row.names[0] ?? '', value) }), ['scene', 'area', ...row.names])
    const parsed = parseCall('scene.show', { id: 'x', area: { col: 0, row: 0, cols: 1, rows: 1 } })
    expect(namesOf(rowsOf('Scenes'))).toEqual(Object.keys(dig(parsed, ['value', 'scene']) ?? {}))
    expect(namesOf(rowsOf('Area'))).toEqual(Object.keys(dig(parsed, ['value', 'scene', 'area']) ?? {}))
  })

  it.each(Object.entries(ELEMENTS))('has the element %s, with every field', (type, least) => {
    const own = rowsOf(type)
    const known = [...own, ...rowsOf('Elements').filter(({ names }) => !own.some((row) => row.names[0] === names[0]))]
    const fields = Object.keys(dig(show({ type, ...least }), ['value', ...ELEMENT]) ?? {}).filter((name) => name !== 'type')
    for (const name of fields) expect(namesOf(known), `${type}.${name}`).toContain(name)
    for (const name of namesOf(own)) expect(fields, `${type}.${name}`).toContain(name)
    for (const row of known) {
      const name = row.names[0] ?? ''
      if (!fields.includes(name)) continue
      // Both ends of a scale cannot be at the same place, and a chart without values has room for some.
      const rest = name === 'min' ? put(least, 'max', undefined) : name === 'max' ? put(least, 'min', undefined) : least
      const isScale = type === 'gauge' && (name === 'min' || name === 'max')
      if (!isScale) checkRow(row, (value) => show({ type, ...put(rest, name, value) }), [...ELEMENT, name])
      else expect(dig(show({ type, ...put(rest, name, undefined) }), ['value', ...ELEMENT, name])).toEqual(JSON.parse(row.cells.Default?.replaceAll('`', '') ?? ''))
    }
  })

  it('has every field of rings and echoes', () => {
    for (const [title, list, least] of [['Rings', 'rings', { at: 0.5 }], ['Echoes', 'echoes', { id: 'x', bearing: 0, distance: 0.5 }]] as const) {
      const parse = (item: object): Parsed<unknown> => show({ type: 'sonar', ...ELEMENTS.sonar, [list]: [item] })
      const place = [...ELEMENT, list, 0]
      expect(namesOf(rowsOf(title))).toEqual(Object.keys(dig(parse(least), ['value', ...place]) ?? {}))
      for (const row of rowsOf(title)) checkRow(row, (value) => parse(put(least, row.names[0] ?? '', value)), [...place, ...row.names])
    }
  })

  it('has every event, error and limit', () => {
    const events: Readonly<Record<ApiEvent['name'], true>> = { key: true, resize: true, shown: true, idle: true, values: true }
    for (const name of Object.keys(events)) section(name)
    expect(Object.fromEntries(rowsOf('Errors').map(({ cells: { Name = '', Code } }) => [Name.replaceAll('`', ''), Number(Code)])))
      .toEqual(API_ERRORS)
    expect(section('Errors').match(/^\| -\d+ /gm)).toHaveLength(Object.keys(API_ERRORS).length)
    const limits = rowsOf('Limits').map(({ cells: { Name = '', Limit = '' } }) => [Name.replaceAll('`', ''), Number.parseInt(Limit, 10)])
    expect(Object.fromEntries(limits)).toEqual(API_LIMITS)
    expect(section('Versions')).toContain(`This is version ${API_PROTOCOL} of the protocol`)
    expect(section('Versions')).toContain(`- Version ${API_PROTOCOL}: `)
    for (const name of [API_SOCKET_VARIABLE, API_TOKEN_VARIABLE]) expect(namesOf(rowsOf('Connection'))).toContain(name)
  })

  it('has links that lead somewhere', () => {
    const anchors = new Set([...SECTIONS.keys()].map((title) => title.toLowerCase().replaceAll(/[^\w -]/g, '').replaceAll(' ', '-')))
    const links = [...DOCUMENT.matchAll(/\]\(#([^)]+)\)/g)].map(([, link = '']) => link)
    expect(links.filter((link) => !anchors.has(link))).toEqual([])
  })

  it('has examples that work', () => {
    const blocks = [...DOCUMENT.matchAll(/^```json\n([\s\S]*?)^```/gm)].map(([, block = '']) => block)
    // One message a line, or one on several lines.
    const messages = blocks.flatMap((block) => (/^\{.*\}$/m.test(block) ? block.trimEnd().split('\n') : [block])).map((text) => JSON.parse(text) as Readonly<Record<string, unknown>>)
    const calls = messages.filter(({ method }) => method !== undefined)
    expect(calls.length).toBeGreaterThan(15)
    for (const { method, params } of calls) {
      const name = String(method)
      const isEvent = ['key', 'resize', 'shown', 'idle', 'values'].includes(name)
      if (isEvent) continue
      const parsed = name === 'hello' ? parseGreeting(params) : isApiMethod(name) ? parseCall(name, params) : { problem: `There is no ${name}` }
      expect(parsed, JSON.stringify(params)).toHaveProperty('value')
    }
  })
})
