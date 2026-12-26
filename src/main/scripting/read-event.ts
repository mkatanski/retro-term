import type { AppleEvent, AppleValue } from '../native/native-addon'
import { isPath } from '../is-path'
import { CHANNEL, EVENTS, PARAMETERS } from './dictionary'
import { readObject, type ScriptObject } from './read-object'
import { ScriptError } from './script-error'

/** Longer than the name of any command. */
export const MAX_NAME = 100

export type ScriptCommand =
  | { readonly kind: 'get' | 'count' | 'exists'; readonly object: ScriptObject }
  /** The folder may begin with `~`. */
  | { readonly kind: 'new'; readonly folder: string | null }
  | { readonly kind: 'show' | 'close'; readonly channel: ScriptObject }
  | { readonly kind: 'press'; readonly name: string }

const APPLICATION: ScriptObject = { kind: 'application' }
const EVERY_CHANNEL: ScriptObject = { kind: 'channels', pick: { by: 'all' }, of: APPLICATION }

function readName(value: AppleValue): string {
  if (typeof value !== 'string') throw new ScriptError('badValue', 'It has to be a text.')
  if (value.length > MAX_NAME) throw new ScriptError('badValue', `It must not be longer than ${MAX_NAME} characters.`)
  return value
}

function readFolder(value: AppleValue): string {
  if (typeof value === 'string' && isPath(value.replace(/^~(?=\/|$)/, '/~'))) return value
  throw new ScriptError('badValue', 'The folder has to be a POSIX path, such as "/tmp" or "~/Documents".')
}

/** `count channels` names the class apart from what has them; a loop asks for the items of a list. */
function readCount(each: AppleValue | undefined, direct: AppleValue): ScriptObject {
  const object = readObject(direct)
  const code = typeof each === 'object' && each !== null && 'code' in each ? each.code : null
  if (object.kind !== 'application') return object
  if (code === CHANNEL) return EVERY_CHANNEL
  throw new ScriptError('notFound', 'The monitor has nothing but channels.')
}

/** The one place where an event becomes a command (SCRIPT-02). Whatever is wrong with it becomes a ScriptError. */
export function readEvent({ kind, parameters }: Pick<AppleEvent, 'kind' | 'parameters'>): ScriptCommand {
  if (parameters === null) throw new ScriptError('badValue', 'That is too much for one event.')
  const { [PARAMETERS.direct]: direct, [PARAMETERS.folder]: folder, [PARAMETERS.each]: each } = parameters
  const required = (): AppleValue => {
    if (direct === undefined) throw new ScriptError('missing', 'Something is missing: which channel, or which command?')
    return direct
  }
  const channel = (value: AppleValue): ScriptObject => {
    const object = readObject(value)
    if (object.kind === 'application') throw new ScriptError('badValue', 'That is no channel.')
    return object
  }
  switch (kind) {
    case EVENTS.get: return { kind: 'get', object: readObject(required()) }
    case EVENTS.exists: return { kind: 'exists', object: readObject(required()) }
    case EVENTS.count: return { kind: 'count', object: readCount(each, direct ?? null) }
    case EVENTS.newChannel: return { kind: 'new', folder: folder === undefined ? null : readFolder(folder) }
    case EVENTS.show: return { kind: 'show', channel: channel(required()) }
    case EVENTS.close: return { kind: 'close', channel: channel(required()) }
    case EVENTS.press: return { kind: 'press', name: readName(required()) }
    case EVENTS.set: throw new ScriptError('notModifiable', 'Nothing here can be set. Use a command instead.')
    default: throw new ScriptError('notUnderstood', 'Retro-Term has no such command.')
  }
}
