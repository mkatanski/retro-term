import type { ApiAnswer, ApiNotice } from '@shared/api'
import { MAX_CHANNELS } from '@shared/commands'
import { WINDOW_COMMANDS, type PopUpContext, type PtySize, type PtySpawnOptions, type WindowCommand } from '@shared/ipc'
import { isRecord } from '../is-record'

const MAX_CELLS_PER_SIDE = 4096
const MAX_ID_LENGTH = 64
const MAX_PATH_LENGTH = 1024
const MAX_LINK_LENGTH = 2048
const MAX_REFUSAL_LENGTH = 200

const isCellCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_CELLS_PER_SIDE

export function parseSize(value: unknown): PtySize | null {
  if (!isRecord(value) || !isCellCount(value.cols) || !isCellCount(value.rows)) return null
  return { cols: value.cols, rows: value.rows }
}

/** A folder that is no path does not cost the user a shell: it is left out. */
export function parseSpawnOptions(value: unknown): PtySpawnOptions | null {
  const size = parseSize(value)
  if (size === null || !isRecord(value) || !isPath(value.cwd)) return size
  return { ...size, cwd: value.cwd }
}

const isPath = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('/') && value.length <= MAX_PATH_LENGTH && !value.includes('\0')

export const isLink = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= MAX_LINK_LENGTH

export function parsePopUp(value: unknown): PopUpContext | null {
  if (!isRecord(value) || typeof value.hasSelection !== 'boolean' || !(value.link === null || isLink(value.link))) return null
  return { hasSelection: value.hasSelection, link: value.link }
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

/** Only its frame: what is in it goes to the client as it is, and nowhere else. */
export function parseApiAnswer(value: unknown): ApiAnswer | null {
  if (!isRecord(value) || !isNumber(value.ticket)) return null
  if (typeof value.refusal === 'string') return { ticket: value.ticket, refusal: value.refusal.slice(0, MAX_REFUSAL_LENGTH) }
  const { result } = value
  return result === null || isRecord(result) ? { ticket: value.ticket, result: result as Extract<ApiAnswer, { result: unknown }>['result'] } : null
}

export function parseApiNotice(value: unknown): ApiNotice | null {
  if (!isRecord(value) || !isNumber(value.client) || !isRecord(value.event) || typeof value.event.name !== 'string') return null
  return { client: value.client, event: value.event as unknown as ApiNotice['event'] }
}

export const parseWindowCommand = (value: unknown): WindowCommand | null => WINDOW_COMMANDS.find((command) => command === value) ?? null

export const isId = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= MAX_ID_LENGTH

export const isText = (value: unknown): value is string => typeof value === 'string'

export const isCharCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export const isCallCount = (value: unknown): value is number => isCharCount(value) && value <= MAX_CHANNELS
