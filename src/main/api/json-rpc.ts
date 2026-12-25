import { API_ERRORS, API_LIMITS, type ApiErrorName, type ApiEvent } from '@shared/api'
import { isRecord } from '../is-record'

/** Null is an id, too. Undefined marks a notification: whoever sends one wants no answer. */
export type CallId = string | number | null | undefined

export type Message =
  | { readonly ok: true; readonly id: CallId; readonly method: string; readonly params: unknown }
  | { readonly ok: false; readonly id: CallId; readonly error: ApiErrorName; readonly problem: string }

const isCallId = (value: unknown): value is CallId =>
  value === undefined || value === null || typeof value === 'number' || (typeof value === 'string' && value.length <= API_LIMITS.id)

export function readMessage(text: string): Message {
  const wrong = (problem: string, id: CallId = null, error: ApiErrorName = 'request'): Message => ({ ok: false, id, error, problem })
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    // The words of the engine would quote the line, and there may be a token in it.
    return wrong('This line is not JSON', null, 'parse')
  }
  if (Array.isArray(value)) return wrong('Batches are not taken: send one message a line')
  if (!isRecord(value)) return wrong('A message must be an object')
  const { id, jsonrpc, method, params } = value
  if (!isCallId(id)) return wrong(`id must be a number or a text of at most ${API_LIMITS.id} characters`)
  if (jsonrpc !== '2.0') return wrong('jsonrpc must be "2.0"', id ?? null)
  if (typeof method !== 'string') return wrong('method must be a text', id ?? null)
  return { ok: true, id, method, params }
}

const encode = (message: object): string => `${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`

export const encodeResult = (id: CallId, result: object | null): string => encode({ id, result })

export const encodeError = (id: CallId, error: ApiErrorName, message: string): string => encode({ id, error: { code: API_ERRORS[error], message } })

export const encodeEvent = ({ name, ...params }: ApiEvent): string => encode({ method: name, params })
