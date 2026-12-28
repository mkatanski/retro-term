import { userInfo } from 'node:os'
import { runPs, type RunPs } from '../pty/find-job'
import { localModes, runStty, type RunStty } from '../pty/stty'
import { FRONT_COLUMNS, programOnTerminal, type FrontProgram } from './front-program'

/** The shell of a channel and its device, e.g. `/dev/ttys012`. */
export interface ChannelTerminal {
  readonly pid: number
  readonly terminal: string | null
}

export interface FrontFinder {
  /** Null while a shell waits at its prompt. Rejects when nobody can tell. */
  readonly inFront: (channel: ChannelTerminal) => Promise<FrontProgram | null>
  /**
   * Whether a program there would read an answer (REMOTE-03): it takes single keys, and it is no shell at its prompt.
   * `cat` leaves whole lines to the terminal, and what is typed for it stays for the shell behind it.
   */
  readonly canRead: (channel: ChannelTerminal) => Promise<boolean>
}

const DEVICE = /^\/dev\/(ttys\d+)$/
/** On a very busy Mac a program may need more than a second just to begin. */
const MOST_TRIES = 3

/** All of it anew each time, so that nothing in an answer is older than one try. */
async function persistently<T>(ask: () => Promise<T>): Promise<T> {
  for (let tries = 1; tries < MOST_TRIES; tries += 1) {
    try {
      return await ask()
    } catch {
      // The next one may be faster.
    }
  }
  return ask()
}

export function createFrontFinder(ps: RunPs = runPs, stty: RunStty = runStty, user = userInfo().uid): FrontFinder {
  const look: FrontFinder['inFront'] = async ({ pid, terminal }) => {
    const [, device] = DEVICE.exec(terminal ?? '') ?? []
    if (device === undefined) throw new Error('This shell has no terminal that can be asked about')
    return programOnTerminal(await ps(['-ww', '-t', device, '-o', FRONT_COLUMNS]), pid, user)
  }
  return {
    inFront: (channel) => persistently(() => look(channel)),
    canRead: async (channel) => {
      try {
        const [front, modes] = await persistently(() => Promise.all([look(channel), stty(channel.terminal ?? '')]))
        return front !== null && localModes(modes).includes('-icanon')
      } catch {
        return false
      }
    },
  }
}
