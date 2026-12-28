import {
  API_LIMITS, isMarks, isReceipt, isStreamSecret, PART_STATES, REMOTE_VERDICTS, type ApiAnswer, type ApiNotice, type PartState, type RemoteVerdict, type StreamHeard,
} from '@shared/api'
import { MAX_CHANNELS } from '@shared/commands'
import {
  WINDOW_COMMANDS, type DockProgress, type NamedFiles, type OpenChannels, type PictureFileKind, type PictureFileRequest, type PopUpContext, type PtySize, type PtySpawnOptions, type WindowCommand,
} from '@shared/ipc'
import { isFileName, isWord, MAX_NAMES } from '@shared/look-up'
import { isPath } from '../is-path'
import { isRecord } from '../is-record'

const MAX_CELLS_PER_SIDE = 4096
const MAX_ID_LENGTH = 64
const MAX_LINK_LENGTH = 2048
const MAX_REFUSAL_LENGTH = 200
const MAX_DROPPED = 1000

const isCellCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_CELLS_PER_SIDE

export function parseSize(value: unknown): PtySize | null {
  if (!isRecord(value) || !isCellCount(value.cols) || !isCellCount(value.rows)) return null
  return { cols: value.cols, rows: value.rows }
}

/** A folder that is no path does not cost the user a shell: it is left out, and so is a channel that cannot be. */
export function parseSpawnOptions(value: unknown): PtySpawnOptions | null {
  const size = parseSize(value)
  if (size === null || !isRecord(value)) return null
  const { cwd, remembered } = value
  return { ...size, ...(isPath(cwd) ? { cwd } : {}), ...(isChannelNumber(remembered) ? { remembered } : {}) }
}

/** Only what may be stored of them comes through (APP-18). */
export function parseOpenChannels(value: unknown): OpenChannels | null {
  if (!isRecord(value) || !isChannelNumber(value.shown) || !Array.isArray(value.open) || value.open.length > MAX_CHANNELS) return null
  const open: OpenChannels['open'][number][] = []
  for (const channel of value.open as unknown[]) {
    if (!isRecord(channel) || !isChannelNumber(channel.number) || !isId(channel.id)) return null
    open.push({ number: channel.number, id: channel.id, folder: isPath(channel.folder) ? channel.folder : null })
  }
  return { open, shown: value.shown }
}

export const isLink = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= MAX_LINK_LENGTH

export function parsePopUp(value: unknown): PopUpContext | null {
  if (!isRecord(value) || typeof value.hasSelection !== 'boolean' || !(value.link === null || isLink(value.link))) return null
  const { word } = value
  if (word !== undefined && !(isText(word) && isWord(word))) return null
  const files = value.files === undefined ? undefined : parseNamedFiles(value.files)
  if (files === null) return null
  return { hasSelection: value.hasSelection, link: value.link, ...(word === undefined ? {} : { word }), ...(files === undefined ? {} : { files }) }
}

/** Names come from the text that a program has printed (APP-16). */
function parseNamedFiles(value: unknown): NamedFiles | null {
  if (!isRecord(value) || !isId(value.session) || !(value.folder === null || isPath(value.folder)) || !Array.isArray(value.names)) return null
  const names: readonly unknown[] = value.names
  if (names.length > MAX_NAMES || !names.every((name) => isText(name) && isFileName(name))) return null
  return { session: value.session, folder: value.folder, names: names.filter(isText) }
}

const PICTURE_FILE_KINDS: readonly PictureFileKind[] = ['file', 'temporary', 'memory']
/** Longer than any name that macOS has. */
const MAX_MEMORY_NAME = 128
const isMemoryName = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= MAX_MEMORY_NAME

export function parsePictureRequest(value: unknown): PictureFileRequest | null {
  if (!isRecord(value)) return null
  const { path, offset, size, isRaw } = value
  const kind = PICTURE_FILE_KINDS.find((one) => one === value.kind)
  if (kind === undefined || !isNumber(offset) || !isNumber(size) || typeof isRaw !== 'boolean') return null
  const isNamed = kind === 'memory' ? isMemoryName : isPath
  if (!isNamed(path)) return null
  return { path, offset, size, kind, isRaw }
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

const isCallId = (value: unknown): value is string | number | null =>
  value === null || typeof value === 'number' || (typeof value === 'string' && value.length <= API_LIMITS.id)

/** Its text comes from a program and is read where every line of the interface is. */
export function parseStreamHeard(value: unknown): StreamHeard | null {
  if (!isRecord(value)) return null
  const { kind, version, seal, isTmux, secret, key, number, typed, text, ids } = value
  if (kind === 'hello') return isNumber(version) && isStreamSecret(seal) && typeof isTmux === 'boolean' ? { kind, version, seal, isTmux } : null
  if (kind === 'ended' || kind === 'reset') return { kind }
  if (!isStreamSecret(secret)) return null
  const isWhole = isText(text) && text.length <= API_LIMITS.lineBytes
  if (kind === 'open') return isWhole && isStreamSecret(key) ? { kind, secret, key, text } : null
  if (kind === 'call') return isWhole && isCharCount(number) ? { kind, secret, number, text } : null
  if (kind === 'here') {
    if (!isCharCount(number)) return null
    if (!isRecord(typed) || !isCharCount(typed.keys) || !isCharCount(typed.orders) || !(typed.receipt === null || isReceipt(typed.receipt))) return null
    return { kind, secret, number, typed: { keys: typed.keys, orders: typed.orders, receipt: typed.receipt } }
  }
  if (kind === 'dropped') return Array.isArray(ids) && ids.length <= MAX_DROPPED && ids.every(isCallId) ? { kind, secret, ids } : null
  return kind === 'bye' || kind === 'long' || kind === 'gap' ? { kind, secret } : null
}

/** Where a part of a channel is: its marks, and what the page has seen of them. */
export function parsePartFound(marks: unknown, state: unknown): { readonly marks: string; readonly state: PartState } | null {
  const known = PART_STATES.find((one) => one === state)
  return isMarks(marks) && known !== undefined ? { marks, state: known } : null
}

export const parseVerdict = (value: unknown): RemoteVerdict | null => REMOTE_VERDICTS.find((verdict) => verdict === value) ?? null

/** One entry of the list of trusted servers, or all of them. */
export const parseForgotten = (value: unknown): number | 'all' | null => (value === 'all' || isNumber(value) ? value : null)

export const parseWindowCommand = (value: unknown): WindowCommand | null => WINDOW_COMMANDS.find((command) => command === value) ?? null

export const isId = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= MAX_ID_LENGTH

export const isText = (value: unknown): value is string => typeof value === 'string'

export const isCharCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export const isChannelNumber = (value: unknown): value is number => isCharCount(value) && value >= 1 && value <= MAX_CHANNELS

export const isCallCount = (value: unknown): value is number => isCharCount(value) && value <= MAX_CHANNELS

export const isDockProgress = (value: unknown): value is DockProgress =>
  value === null || value === 'unknown' || (isCharCount(value) && value <= 100)
