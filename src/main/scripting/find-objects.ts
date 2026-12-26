import type { AppleValue } from '../native/native-addon'
import { APPLICATION_PROPERTIES, CHANNEL, CHANNEL_PROPERTIES } from './dictionary'
import type { Pick, Relation, ScriptObject, Test } from './read-object'
import { ScriptError } from './script-error'

export interface ScriptChannel {
  readonly number: number
  readonly title: string
  readonly folder: string | null
  readonly isShown: boolean
  readonly isBusy: boolean
}

/** What a script can ask about, at one moment. */
export interface Monitor {
  readonly name: string
  readonly version: string
  /** In ascending order. */
  readonly channels: readonly ScriptChannel[]
}

/** What a script has named. */
export type Found =
  | { readonly kind: 'application' }
  | { readonly kind: 'channel'; readonly channel: ScriptChannel }
  | { readonly kind: 'value'; readonly value: AppleValue }
  | { readonly kind: 'list'; readonly items: readonly Found[] }

const code = (type: string, text: string): AppleValue => ({ type, code: text })
const MISSING = code('type', 'msng')

/** `channel id 3 of application "Retro-Term"`. */
export const channelReference = (number: number): AppleValue =>
  ({ type: 'obj ', fields: { want: code('type', CHANNEL), form: code('enum', 'ID  '), seld: number, from: null } })

const noSuchProperty = (): ScriptError => new ScriptError('notFound', 'There is no such property.')

function propertyOf(channel: ScriptChannel, property: string): AppleValue {
  switch (property) {
    case CHANNEL_PROPERTIES.id: return channel.number
    case CHANNEL_PROPERTIES.title: return channel.title
    case CHANNEL_PROPERTIES.folder: return channel.folder ?? MISSING
    case CHANNEL_PROPERTIES.shown: return channel.isShown
    case CHANNEL_PROPERTIES.busy: return channel.isBusy
    case 'pcls': return code('type', CHANNEL)
    default: throw noSuchProperty()
  }
}

function propertyOfApplication(monitor: Monitor, property: string): Found {
  switch (property) {
    case APPLICATION_PROPERTIES.name: return { kind: 'value', value: monitor.name }
    case APPLICATION_PROPERTIES.version: return { kind: 'value', value: monitor.version }
    case APPLICATION_PROPERTIES.shown: {
      const channel = monitor.channels.find(({ isShown }) => isShown)
      if (channel !== undefined) return { kind: 'channel', channel }
    }
  }
  throw noSuchProperty()
}

/** AppleScript, too, takes no notice of capitals. */
const asText = (value: AppleValue): string => (typeof value === 'string' ? value.normalize().toLowerCase() : '')

function compare(one: AppleValue, relation: Relation, other: AppleValue): boolean {
  if (typeof one !== typeof other) return false
  if (typeof one === 'boolean') return relation === 'equal' && one === other
  const [a, b] = typeof one === 'number' && typeof other === 'number' ? [one, other] : [asText(one), asText(other)]
  switch (relation) {
    case 'equal': return a === b
    case 'more': return a > b
    case 'at-least': return a >= b
    case 'less': return a < b
    case 'at-most': return a <= b
    case 'contains': return typeof a === 'string' && a.includes(String(b))
    case 'begins': return typeof a === 'string' && a.startsWith(String(b))
    case 'ends': return typeof a === 'string' && a.endsWith(String(b))
  }
}

function isTrueOf(channel: ScriptChannel, test: Test): boolean {
  switch (test.kind) {
    case 'compare': return compare(propertyOf(channel, test.property), test.relation, test.value)
    case 'and': return test.terms.every((term) => isTrueOf(channel, term))
    case 'or': return test.terms.some((term) => isTrueOf(channel, term))
    case 'not': return !test.terms.some((term) => isTrueOf(channel, term))
  }
}

/** On the monitor itself, `channel 3` is the one with that number, so that a gap never leads into the wrong shell. */
function pickFrom(channels: readonly ScriptChannel[], pick: Pick, isMonitor: boolean): Found {
  const one = (channel: ScriptChannel | undefined, name: string): Found => {
    if (channel === undefined) throw new ScriptError('notFound', `There is no ${name}.`)
    return { kind: 'channel', channel }
  }
  switch (pick.by) {
    case 'all': return { kind: 'list', items: channels.map((channel) => ({ kind: 'channel', channel })) }
    case 'test': return pickFrom(channels.filter((channel) => isTrueOf(channel, pick.test)), { by: 'all' }, false)
    case 'id': return one(channels.find(({ number }) => number === pick.id), `channel ${pick.id}`)
    case 'middle': return one(channels[Math.floor((channels.length - 1) / 2)], 'channel')
    case 'index': {
      const { index } = pick
      if (index < 0) return one(channels.at(index), `channel ${index}`)
      return one(isMonitor ? channels.find(({ number }) => number === index) : channels[index - 1], `channel ${index}`)
    }
  }
}

const channelsIn = (found: Found): readonly ScriptChannel[] =>
  (found.kind === 'list' ? found.items.flatMap((item) => (item.kind === 'channel' ? [item.channel] : [])) : [])

/** Finds what a script has named. */
export function findObjects(object: ScriptObject, monitor: Monitor): Found {
  if (object.kind === 'application') return object
  const container = findObjects(object.of, monitor)
  if (object.kind === 'channels') {
    const isMonitor = container.kind === 'application'
    return pickFrom(isMonitor ? monitor.channels : channelsIn(container), object.pick, isMonitor)
  }
  const read = (of: Found): Found => {
    switch (of.kind) {
      case 'application': return propertyOfApplication(monitor, object.code)
      case 'channel': return { kind: 'value', value: propertyOf(of.channel, object.code) }
      case 'list': return { kind: 'list', items: of.items.map(read) }
      case 'value': throw noSuchProperty()
    }
  }
  return read(container)
}

/** As the script gets it. */
export function valueOf(found: Found): AppleValue {
  switch (found.kind) {
    case 'application': throw new ScriptError('badValue', 'Ask for its channels.')
    case 'channel': return channelReference(found.channel.number)
    case 'value': return found.value
    case 'list': return found.items.map(valueOf)
  }
}

/** The number of the one channel that a command is about. */
export function oneChannel(object: ScriptObject, monitor: Monitor): number {
  const found = findObjects(object, monitor)
  const [only, ...others] = found.kind === 'list' ? found.items : [found]
  if (only?.kind !== 'channel' || others.length > 0) throw new ScriptError('notFound', 'It has to be one channel.')
  return only.channel.number
}
