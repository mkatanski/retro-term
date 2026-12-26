import { localModes, runStty, STTY_LIMIT_MS, type RunStty } from '../pty/stty'

export const ANSWER_LIMIT_MS = STTY_LIMIT_MS
const TERMINAL = /^\/dev\/ttys\d+$/

/**
 * Whether a program reads a line that nobody may see (SEC-01), from what `stty -a` prints: the terminal collects lines
 * but echoes nothing. An editor and the prompt of a shell take single keys, so they do not count.
 */
export function readsPassword(modes: string): boolean {
  const flags = localModes(modes)
  return flags.includes('icanon') && flags.includes('-echo')
}

/** Asks macOS what the program in a terminal such as `/dev/ttys012` does with it. Null when there is no answer in time. */
export function createPasswordProbe(run: RunStty = runStty): (terminal: string) => Promise<boolean | null> {
  /** Also one that nobody waits for any more: there are never two (SEC-05). */
  let isRunning = false

  return (terminal) => {
    if (!TERMINAL.test(terminal)) return Promise.resolve(false)
    if (isRunning) return Promise.resolve(null)
    isRunning = true
    return new Promise((resolve) => {
      const limit = setTimeout(() => { resolve(null) }, ANSWER_LIMIT_MS)
      void run(terminal).then(readsPassword, () => null).then((reads) => {
        isRunning = false
        clearTimeout(limit)
        resolve(reads)
      })
    })
  }
}
