import type { Channel, ChannelBank } from '../channels'

/** The question stands this long. */
export const QUESTION_SECONDS = 4
/** With it, the question fits into a window of 60 columns. */
const LONGEST_NAME = 20

type ClosableChannel = Pick<Channel, 'number' | 'id' | 'state'>

export interface ChannelCloserOptions {
  readonly bank: Pick<ChannelBank, 'close'> & { readonly shown: ClosableChannel; readonly open: readonly ClosableChannel[] }
  /** The program that runs in the shell with this id. Main answers within about a second. */
  readonly jobOf: (id: string) => Promise<string | null>
  /** `confirmClose` of the settings. */
  readonly confirms: () => boolean
  readonly ask: (question: string, seconds: number) => void
  readonly now: () => number
}

/** Closes the channel that is shown. When a program runs there, it takes two calls (APP-11). */
export function createChannelCloser({ bank, jobOf, confirms, ask, now }: ChannelCloserOptions): () => void {
  let asked: { readonly channel: ClosableChannel; readonly until: number } | null = null
  let isLooking = false
  /** The channels shown when it was called meanwhile. */
  let waiting: ClosableChannel[] = []

  const look = async (channel: ClosableChannel, id: string): Promise<void> => {
    isLooking = true
    // Rather lose a job than be unable to close.
    const job = await jobOf(id).catch(() => null)
    isLooking = false
    // Whoever has changed the channel since then did not mean the one that is there now.
    const calls = waiting.filter((shown) => shown === bank.shown).length
    waiting = []
    if (job === null) {
      if (bank.open.includes(channel)) bank.close(channel.number)
    } else if (channel === bank.shown) {
      asked = { channel, until: now() + QUESTION_SECONDS }
      const name = [...job.toUpperCase()].slice(0, LONGEST_NAME).join('')
      ask(`${name} IS RUNNING - AGAIN TO CLOSE`, QUESTION_SECONDS)
      // Whoever has called again has not seen the question yet.
      return
    }
    for (let call = 0; call < calls; call += 1) close()
  }

  const close = (): void => {
    if (isLooking) {
      waiting.push(bank.shown)
      return
    }
    const channel = bank.shown
    const isConfirmed = asked?.channel === channel && now() < asked.until
    asked = null
    if (isConfirmed || !confirms() || channel.id === null || channel.state !== 'running') bank.close(channel.number)
    else void look(channel, channel.id)
  }
  return close
}
