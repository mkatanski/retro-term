import { MAX_CHANNELS } from '@shared/commands'
import { WINDOW_COMMANDS, type PtySpawnOptions, type WindowCommand } from '@shared/ipc'
import { isRecord } from '../is-record'

const MAX_CELLS_PER_SIDE = 4096
const MAX_ID_LENGTH = 64

const isCellCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_CELLS_PER_SIDE

export function parseSpawnOptions(value: unknown): PtySpawnOptions | null {
  if (!isRecord(value) || !isCellCount(value.cols) || !isCellCount(value.rows)) return null
  return { cols: value.cols, rows: value.rows }
}

export const parseWindowCommand = (value: unknown): WindowCommand | null => WINDOW_COMMANDS.find((command) => command === value) ?? null

export const isId = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= MAX_ID_LENGTH

export const isText = (value: unknown): value is string => typeof value === 'string'

export const isCharCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export const isCallCount = (value: unknown): value is number => isCharCount(value) && value <= MAX_CHANNELS
