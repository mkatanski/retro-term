import type { OpenChannels } from '@shared/ipc'
import type { Channel } from '../channels'
import type { LoopClock } from './frame-loop'
import { createLatestOnly } from './latest-only'

/** Seconds between two looks at the output: a program may tell of another folder thousands of times a second. */
export const MEMORY_PAUSE = 0.25

export interface ChannelMemoryOptions {
  readonly clock: Pick<LoopClock, 'now' | 'later'>
  readonly bank: () => {
    readonly open: readonly Pick<Channel, 'number' | 'id' | 'folder' | 'state'>[]
    readonly shown: Pick<Channel, 'number'>
  }
  readonly remember: (channels: OpenChannels) => void
}

/** Lets main know which channels are open and where their shells are, for the next start (APP-17). */
export interface ChannelMemory {
  /** The user may have opened, closed or chosen a channel. */
  readonly changed: () => void
  /** There was output, and with it perhaps another folder. */
  readonly look: () => void
  /** The user has closed the last one: there is nothing to come back. */
  readonly forget: () => void
}

export function createChannelMemory({ clock, bank, remember }: ChannelMemoryOptions): ChannelMemory {
  let isOver = false
  let told = ''

  const tell = (): void => {
    const { open, shown } = bank()
    // Should the page crash now, all of them are to come back, not only those that were there first.
    if (isOver || open.some(({ state }) => state === 'starting')) return
    const running = open.flatMap(({ number, id, folder, state }) => (state === 'running' && id !== null ? [{ number, id, folder }] : []))
    const channels = { open: running, shown: shown.number }
    const text = JSON.stringify(channels)
    // Channels whose shells cannot start are no reason to forget those from before.
    if (running.length === 0 || text === told) return
    told = text
    remember(channels)
  }
  const tellNowAndThen = createLatestOnly<null>({ clock, pause: MEMORY_PAUSE, write: tell })

  return {
    changed: tell,
    look: () => { tellNowAndThen(null) },
    forget() {
      isOver = true
      remember({ open: [], shown: 1 })
    },
  }
}
