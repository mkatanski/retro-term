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

export function createFrontFinder(ps: RunPs = runPs, stty: RunStty = runStty, user = userInfo().uid): FrontFinder {
  const inFront: FrontFinder['inFront'] = async ({ pid, terminal }) => {
    const [, device] = DEVICE.exec(terminal ?? '') ?? []
    if (device === undefined) throw new Error('This shell has no terminal that can be asked about')
    return programOnTerminal(await ps(['-ww', '-t', device, '-o', FRONT_COLUMNS]), pid, user)
  }
  return {
    inFront,
    canRead: async (channel) => {
      try {
        const [front, modes] = await Promise.all([inFront(channel), stty(channel.terminal ?? '')])
        return front !== null && localModes(modes).includes('-icanon')
      } catch {
        return false
      }
    },
  }
}
