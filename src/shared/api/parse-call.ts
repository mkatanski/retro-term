import { BUTTON_COUNT, LEGEND_LENGTH } from '../buttons'
import { EFFECT_LEVELS, FONT_SIZES, IDLE_MINUTES, PHOSPHOR_IDS } from '../settings'
import { API_LIMITS } from './limits'
import { MARK_DIGITS, type ScreenPart } from './marks'
import { parseScene, parseSceneUpdate } from './parse-scene'
import {
  API_EFFECTS, API_LAMPS, API_SOUNDS,
  type ApiCall, type ApiMethod, type ClaimedKey, type MonitorKey, type MonitorPatch, type MonitorValues,
} from './protocol'
import { ParamError, Reader } from './reader'

/** What hello says; main keeps the token to itself. */
export interface Greeting {
  readonly token: string
  readonly name: string
  /** What the client sets stays until its shell ends, not only while it is connected. */
  readonly keep: boolean
}

/** What a program says that comes through its terminal (docs/PRD-remote.md, 4.1). */
export interface Opening extends Pick<Greeting, 'name'> {
  readonly protocol: number
  /** What it has of the screen when there is a tmux on the way; null for all of it. */
  readonly part: ScreenPart | null
}

export type Parsed<T> = { readonly value: T } | { readonly problem: string }

const unit = (reader: Reader): number => reader.number(0, 1)

const VALUES: { readonly [Key in MonitorKey]: (reader: Reader) => NonNullable<MonitorValues[Key]> } = {
  phosphor: (reader) => reader.oneOf(PHOSPHOR_IDS),
  brightness: unit,
  glow: unit,
  interference: unit,
  effects: (reader) => reader.oneOf(EFFECT_LEVELS),
  burnIn: unit,
  glass: unit,
  fontSize: (reader) => reader.oneOf(FONT_SIZES),
  hum: unit,
  keyClicks: (reader) => reader.boolean(),
  slowScan: (reader) => reader.boolean(),
  load: unit,
  idleMinutes: (reader) => reader.oneOf(IDLE_MINUTES),
}
export const MONITOR_KEYS = Object.keys(VALUES) as MonitorKey[]

/** The same, for code that does not care which value it reads. */
const READERS: Readonly<Record<MonitorKey, (reader: Reader) => MonitorValues[MonitorKey]>> = VALUES

function parsePatch(reader: Reader): MonitorPatch {
  const fields = reader.fields(MONITOR_KEYS)
  const given = MONITOR_KEYS.filter((key) => !fields[key].isMissing)
  return Object.fromEntries(given.map((key) => [key, fields[key].orNull(READERS[key])]))
}

function parseLamps(reader: Reader): Extract<ApiCall, { method: 'lamps.set' }>['lamps'] {
  const fields = reader.fields(API_LAMPS)
  return Object.fromEntries(API_LAMPS.filter((lamp) => !fields[lamp].isMissing).map((lamp) => [lamp, fields[lamp].orNull(unit)]))
}

function parseKeys(reader: Reader): Readonly<Record<number, ClaimedKey | null>> {
  const numbers = Array.from({ length: BUTTON_COUNT }, (_, index) => String(index + 1))
  const fields = reader.fields(numbers)
  const claim = (key: Reader): ClaimedKey => {
    const { legend, light } = key.fields(['legend', 'light'])
    return { legend: legend.text(LEGEND_LENGTH, ''), light: light.number(0, 1, 0) }
  }
  const given = numbers.flatMap((number) => {
    const key = fields[number]
    return key === undefined || key.isMissing ? [] : [[number, key.orNull(claim)] as const]
  })
  return Object.fromEntries(given)
}

function parsePart(reader: Reader): ScreenPart {
  const { marks, cols, rows } = reader.fields(['marks', 'cols', 'rows'])
  return { marks: marks.digits(2 * MARK_DIGITS), cols: cols.integer(1, 4096), rows: rows.integer(1, 4096) }
}

const CALLS: Readonly<Record<Exclude<ApiMethod, 'hello'>, (params: Reader) => ApiCall>> = {
  'monitor.get': (params) => {
    params.fields([])
    return { method: 'monitor.get' }
  },
  'monitor.set': (params) => ({ method: 'monitor.set', values: parsePatch(params) }),
  'effect.play': (params) => ({ method: 'effect.play', effect: params.fields(['name']).name.oneOf(API_EFFECTS) }),
  'sound.play': (params) => ({ method: 'sound.play', sound: params.fields(['name']).name.oneOf(API_SOUNDS) }),
  'lamps.set': (params) => ({ method: 'lamps.set', lamps: parseLamps(params) }),
  'keys.set': (params) => ({ method: 'keys.set', keys: parseKeys(params) }),
  'osd.show': (params) => {
    const { label, value } = params.fields(['label', 'value'])
    return { method: 'osd.show', label: label.name(API_LIMITS.name), value: value.isMissing ? '' : value.isNumber ? value.number(0, 100) : value.text(API_LIMITS.name) }
  },
  'scene.show': (params) => ({ method: 'scene.show', scene: parseScene(params) }),
  'scene.update': (params) => ({ method: 'scene.update', update: parseSceneUpdate(params) }),
  'scene.remove': (params) => ({ method: 'scene.remove', id: params.fields(['id']).id.orNull((id) => id.name(API_LIMITS.id)) }),
  'part.set': (params) => ({ method: 'part.set', part: parsePart(params) }),
  'idle.set': (params) => ({ method: 'idle.set', on: params.fields(['on']).on.boolean() }),
  release: (params) => {
    params.fields([])
    return { method: 'release' }
  },
}

/** The calls a client may make once it has said hello. */
export const API_METHODS = Object.keys(CALLS) as Exclude<ApiMethod, 'hello'>[]
export const isApiMethod = (value: unknown): value is (typeof API_METHODS)[number] => API_METHODS.some((method) => method === value)

function attempt<T>(read: () => T): Parsed<T> {
  try {
    return { value: read() }
  } catch (error) {
    if (error instanceof ParamError) return { problem: error.message }
    throw error
  }
}

export const parseCall = (method: (typeof API_METHODS)[number], params: unknown): Parsed<ApiCall> => attempt(() => CALLS[method](new Reader(params)))

/** `protocol` is the newest version the client knows; ours is in the answer. */
export const parseGreeting = (params: unknown): Parsed<Greeting> => attempt(() => {
  const { token, name, keep, protocol } = new Reader(params).fields(['token', 'name', 'keep', 'protocol'])
  protocol.integer(1, 1_000_000, 1)
  return { token: token.text(256), name: name.text(API_LIMITS.name, ''), keep: keep.boolean(false) }
})

/** The same without a token and `keep`, which mean nothing on another machine. */
export const parseOpening = (params: unknown): Parsed<Opening> => attempt(() => {
  const { name, protocol, part } = new Reader(params).fields(['name', 'protocol', 'part'])
  return { name: name.text(API_LIMITS.name, ''), protocol: protocol.integer(1, 1_000_000, 1), part: part.orNull(parsePart) }
})
