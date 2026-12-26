import { MAX_CHANNELS } from '@shared/commands'
import { looksOffLimits } from '../files/follow-path'
import { isPath } from '../is-path'
import { isRecord } from '../is-record'

/** All that is stored of a channel (APP-18). */
export interface StoredChannel {
  readonly number: number
  /** Path; '' when it was damaged, and then it is the next choice (SHELL-10). */
  readonly shell: string
  /** Null for the home directory. */
  readonly folder: string | null
}

export interface StoredChannels {
  /** In ascending order. */
  readonly open: readonly StoredChannel[]
  /** One of `open`, unless there is none. */
  readonly shown: number
}

export const NO_CHANNELS: StoredChannels = { open: [], shown: 1 }

/** Whatever the file says, this can be opened. What is damaged is left out, and so is all that does not belong there. */
export function sanitizeChannels(value: unknown): StoredChannels {
  if (!isRecord(value) || !Array.isArray(value.open)) return NO_CHANNELS
  const entries = value.open as readonly unknown[]
  const open: StoredChannel[] = []
  for (let number = 1; number <= MAX_CHANNELS; number += 1) {
    const entry = entries.find((one) => isRecord(one) && one.number === number)
    if (isRecord(entry)) open.push({ number, shell: isShellPath(entry.shell) ? entry.shell : '', folder: isFolderPath(entry.folder) ? entry.folder : null })
  }
  const [first] = open
  if (first === undefined) return NO_CHANNELS
  return { open, shown: open.find(({ number }) => number === value.shown)?.number ?? first.number }
}

/** Output names folders (OSC 7), and a start must not look for other machines because of it. */
const isFolderPath = (value: unknown): value is string => isPath(value) && !looksOffLimits(value)
/** As strict as the setting `shell`. */
const isShellPath = (value: unknown): value is string => isPath(value) && !/\p{Cc}/u.test(value)
