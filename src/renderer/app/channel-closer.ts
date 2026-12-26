import type { Channel, ChannelBank } from '../channels'

/** The question stands this long. */
export const QUESTION_SECONDS = 4
/** With it, the question fits into a window of 60 columns. */
const LONGEST_NAME = 20

type ClosableChannel = Pick<Channel, 'number' | 'id' | 'state' | 'isWorking'>

/** Something runs, but nobody can say what. */
const SOME_PROGRAM = 'a program'

export interface ChannelCloserOptions {
  readonly bank: Pick<ChannelBank, 'close'> & { readonly shown: ClosableChannel; readonly open: readonly ClosableChannel[] }
  /** The program that runs in the shell with this id. Main answers within about a second, or fails. */
  readonly jobOf: (id: string) => Promise<string | null>
  /** `confirmClose` of the settings. */
  readonly confirms: () => boolean
  readonly ask: (question: string, seconds: number) => void
  /** Turns the tube to this one. */
  readonly show: (number: number) => void
  readonly now: () => number
}

export interface ChannelCloser {
  /** Closes the channel that is shown. When a program runs there, it takes two calls (APP-11). */
  readonly close: () => void
  /**
   * For a script (SCRIPT-02). Resolves to null when the channel is closed. When a program runs there, or the shell itself
   * is at work, it resolves to the name of that: the channel is shown and the user asked, whatever the setting says, whose yes is a call of `close`. Another
   * request never is. `isAtWork`: main has seen that something goes on there.
   */
  readonly request: (channel: ClosableChannel, isAtWork: boolean) => Promise<string | null>
}

export function createChannelCloser({ bank, jobOf, confirms, ask, show, now }: ChannelCloserOptions): ChannelCloser {
  let asked: { readonly channel: ClosableChannel; readonly until: number } | null = null
  let isLooking = false
  /** The channels shown when it was called meanwhile. */
  let waiting: ClosableChannel[] = []

  const hasShell = ({ id, state }: ClosableChannel): boolean => id !== null && state === 'running'

  const question = (channel: ClosableChannel, job: string): void => {
    asked = { channel, until: now() + QUESTION_SECONDS }
    const name = [...job.toUpperCase()].slice(0, LONGEST_NAME).join('')
    ask(`${name} IS RUNNING - AGAIN TO CLOSE`, QUESTION_SECONDS)
  }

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
      question(channel, job)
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
    if (isConfirmed || !confirms() || !hasShell(channel) || channel.id === null) bank.close(channel.number)
    else void look(channel, channel.id)
  }

  return {
    close,
    async request(channel, isAtWork) {
      const { number, id } = channel
      // Unlike the user, a script can be told to come back. Between two programs of a loop none is to be found.
      const job = !hasShell(channel) || id === null ? null : (await jobOf(id).catch(() => SOME_PROGRAM)) ?? (isAtWork || channel.isWorking ? SOME_PROGRAM : null)
      // Its number may belong to another one by now.
      if (!bank.open.includes(channel)) return null
      if (job === null) {
        bank.close(number)
        return null
      }
      if (channel !== bank.shown) show(number)
      // A question that stands need not be asked again.
      if (asked?.channel !== channel || now() >= asked.until) question(channel, job)
      return job
    },
  }
}
