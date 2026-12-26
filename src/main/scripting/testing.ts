import type { AppleEvent, AppleValue } from '../native/native-addon'
import { OURS, SENDERS } from './fake-apple-events'

type Fields = Readonly<Record<string, AppleValue>>

export const type = (code: string): AppleValue => ({ type: 'type', code })
export const all: AppleValue = { type: 'abso', code: 'all ' }
/** The one that a test of `whose` is about. */
export const examined: AppleValue = { type: 'exmn', fields: {} }

/** An object as AppleScript writes it down. */
export const object = (want: string, form: string, seld: AppleValue, from: AppleValue = null): AppleValue =>
  ({ type: 'obj ', fields: { want: type(want), form: { type: 'enum', code: form }, seld, from } })
export const channel = (index: AppleValue): AppleValue => object('RTch', 'indx', index)
export const channelId = (id: AppleValue): AppleValue => object('RTch', 'ID  ', id)
export const property = (code: string, from: AppleValue = null): AppleValue => object('prop', 'prop', type(code), from)
export const compare = (one: AppleValue, relation: string, other: AppleValue): AppleValue =>
  ({ type: 'cmpd', fields: { relo: { type: 'enum', code: relation }, obj1: one, obj2: other } })
export const logic = (operator: string, ...terms: AppleValue[]): AppleValue =>
  ({ type: 'logi', fields: { logc: { type: 'enum', code: operator }, term: terms } })

let ticket = 0

export const event = (kind: string, parameters: Fields | null = {}, sender: Partial<AppleEvent> = {}): AppleEvent =>
  ({ ticket: (ticket += 1), kind, parameters, senders: [SENDERS.outside, SENDERS.outside], ours: OURS, ...sender })
