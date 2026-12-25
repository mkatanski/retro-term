import { decodeClipboard } from '../terminal'
import { createLatestOnly, type LatestOnlyOptions } from './latest-only'

/** Seconds between two texts, each of which may be a megabyte that goes through the whole app. */
const PAUSE = 0.1

export interface ProgramClipboardOptions<Channel> extends Pick<LatestOnlyOptions<unknown>, 'clock'> {
  /** Whether programs of this channel may write right now. */
  readonly mayWrite: (channel: Channel) => boolean
  readonly write: (text: string) => Promise<void>
  readonly onCopied: () => void
}

/** What programs put on the clipboard (CLIP-01), still encoded as it came. */
export function createProgramClipboard<Channel>({ clock, mayWrite, write, onCopied }: ProgramClipboardOptions<Channel>): (channel: Channel, encoded: string) => void {
  const pass = createLatestOnly<{ readonly channel: Channel; readonly encoded: string }>({
    clock,
    pause: PAUSE,
    write: ({ channel, encoded }) => {
      // It may have waited, and somebody else be in front by now.
      const text = mayWrite(channel) ? decodeClipboard(encoded) : null
      if (text === null) return
      write(text).then(onCopied, (error: unknown) => { console.warn('The clipboard could not be used', error) })
    },
  })
  return (channel, encoded) => {
    if (mayWrite(channel)) pass({ channel, encoded })
  }
}
