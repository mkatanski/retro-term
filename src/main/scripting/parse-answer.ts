import { MAX_CHANNELS } from '@shared/commands'
import type { PageChannel, ScriptAnswer } from '@shared/scripting'
import { isPath } from '../is-path'
import { isRecord } from '../is-record'
import { isId } from '../ipc/validate'

const LONGEST_TITLE = 1_000
const LONGEST_REFUSAL = 200

const isWhole = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

function parseChannel(value: unknown): PageChannel | null {
  if (!isRecord(value)) return null
  const { number, id, title, folder, isWorking, isShown } = value
  if (!isWhole(number) || number < 1 || number > MAX_CHANNELS || !(id === null || isId(id))) return null
  if (typeof title !== 'string' || !(folder === null || isPath(folder)) || typeof isWorking !== 'boolean' || typeof isShown !== 'boolean') return null
  return { number, id, title: title.slice(0, LONGEST_TITLE), folder, isWorking, isShown }
}

/** Only what a script may learn comes through, whatever else the page has said (SCRIPT-04). */
export function parseScriptAnswer(value: unknown): ScriptAnswer | null {
  if (!isRecord(value) || !isWhole(value.ticket)) return null
  const { ticket, refusal, channels } = value
  if (typeof refusal === 'string') return { ticket, refusal: refusal.slice(0, LONGEST_REFUSAL) }
  if (!Array.isArray(channels) || channels.length > MAX_CHANNELS) return null
  const parsed = (channels as readonly unknown[]).map(parseChannel).filter((channel) => channel !== null)
  return parsed.length === channels.length ? { ticket, channels: parsed } : null
}
