import type { AppleValue } from '../native/native-addon'
import { CHANNEL } from './dictionary'
import { ScriptError } from './script-error'

/** Which of several channels: counted from 1, or from the end below 0. */
export type Pick =
  | { readonly by: 'all' | 'middle' }
  | { readonly by: 'index'; readonly index: number }
  | { readonly by: 'id'; readonly id: number }
  | { readonly by: 'test'; readonly test: Test }

/** What a script names, from the outside in. */
export type ScriptObject =
  | { readonly kind: 'application' }
  | { readonly kind: 'channels'; readonly pick: Pick; readonly of: ScriptObject }
  | { readonly kind: 'property'; readonly code: string; readonly of: ScriptObject }

/** What has to be true of a channel: `whose busy is true`. */
export type Test =
  | { readonly kind: 'compare'; readonly property: string; readonly relation: Relation; readonly value: AppleValue }
  | { readonly kind: 'and' | 'or' | 'not'; readonly terms: readonly Test[] }

const RELATIONS = { '=   ': 'equal', '>   ': 'more', '>=  ': 'at-least', '<   ': 'less', '<=  ': 'at-most', cont: 'contains', bgwt: 'begins', ends: 'ends' } as const
export type Relation = (typeof RELATIONS)[keyof typeof RELATIONS]
const OPERATORS = { 'AND ': 'and', 'OR  ': 'or', 'NOT ': 'not' } as const
const ORDINALS = {
  'all ': { by: 'all' }, firs: { by: 'index', index: 1 }, last: { by: 'index', index: -1 }, midd: { by: 'middle' },
  // `some channel`: whichever.
  'any ': { by: 'middle' },
} as const satisfies Record<string, Pick>

type Fields = Readonly<Record<string, AppleValue>>

const lookUp = <Table extends object>(table: Table, key: string): Table[keyof Table] | undefined =>
  (Object.hasOwn(table, key) ? table[key as keyof Table] : undefined)

/** The fields of a record of this type, or null. */
function fieldsOf(value: AppleValue | undefined, type: string): Fields | null {
  if (typeof value !== 'object' || value === null || !('type' in value) || value.type !== type) return null
  return 'fields' in value ? value.fields : null
}

const codeOf = (value: AppleValue | undefined): string | null =>
  (typeof value === 'object' && value !== null && 'code' in value ? value.code : null)

const isWhole = (value: AppleValue | undefined): value is number => typeof value === 'number' && Number.isSafeInteger(value)

const noChannel = (): ScriptError => new ScriptError('badValue', 'That is no channel.')

function readPick(form: string | null, seld: AppleValue | undefined): Pick {
  const ordinal = codeOf(seld)
  switch (form) {
    case 'indx': {
      const pick = ordinal === null ? undefined : lookUp(ORDINALS, ordinal)
      if (pick !== undefined) return pick
      if (isWhole(seld)) return { by: 'index', index: seld }
      break
    }
    case 'ID  ':
      if (isWhole(seld)) return { by: 'id', id: seld }
      break
    case 'test':
      return { by: 'test', test: readTest(seld) }
    case null:
      break
    default:
      throw new ScriptError('notFound', 'A channel is named by its number.')
  }
  throw noChannel()
}

/** One channel cannot have channels, but several can be chosen from. */
const hasChannels = (object: ScriptObject): boolean =>
  object.kind === 'application' || (object.kind === 'channels' && (object.pick.by === 'all' || object.pick.by === 'test'))

/** Reads the name of an object, as AppleScript puts it into an event. */
export function readObject(value: AppleValue | undefined): ScriptObject {
  if (value === null) return { kind: 'application' }
  const fields = fieldsOf(value, 'obj ')
  if (fields === null) throw noChannel()
  const { want, form, seld, from = null } = fields
  const wanted = codeOf(want)
  const of = readObject(from)
  if (codeOf(form) === 'prop') {
    const code = codeOf(seld)
    if (code === null) throw noChannel()
    return { kind: 'property', code, of }
  }
  // An item of a list of channels, in a loop.
  if (wanted !== CHANNEL && !(wanted === 'cobj' && of.kind === 'channels')) throw new ScriptError('notFound', 'The monitor has nothing but channels.')
  const pick = readPick(codeOf(form), seld)
  if (!hasChannels(of)) throw new ScriptError('notFound', 'A channel has no channels.')
  return { kind: 'channels', pick, of }
}

function readTest(value: AppleValue | undefined): Test {
  const logic = fieldsOf(value, 'logi')
  if (logic !== null) {
    const kind = lookUp(OPERATORS, codeOf(logic.logc) ?? '')
    const { term } = logic
    if (kind !== undefined && Array.isArray(term) && term.length > 0) return { kind, terms: (term as readonly AppleValue[]).map(readTest) }
  }
  const comparison = fieldsOf(value, 'cmpd')
  const relation = lookUp(RELATIONS, codeOf(comparison?.relo) ?? '')
  const subject = fieldsOf(comparison?.obj1, 'obj ')
  const property = codeOf(subject?.seld)
  if (relation === undefined || property === null || codeOf(subject?.form) !== 'prop' || fieldsOf(subject?.from, 'exmn') === null) {
    throw new ScriptError('badValue', 'Channels cannot be chosen that way.')
  }
  return { kind: 'compare', property, relation, value: comparison?.obj2 ?? null }
}

const testUses = (test: Test, code: string): boolean =>
  (test.kind === 'compare' ? test.property === code : test.terms.some((term) => testUses(term, code)))

/** Whether this property has to be known to find the object. */
export function usesProperty(object: ScriptObject, code: string): boolean {
  if (object.kind === 'application') return false
  if (object.kind === 'property' ? object.code === code : object.pick.by === 'test' && testUses(object.pick.test, code)) return true
  return usesProperty(object.of, code)
}
