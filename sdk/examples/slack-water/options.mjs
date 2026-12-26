// What can be said on the command line.
import { parseArgs } from 'node:util'
import { HELP } from './text/help.mjs'

export const USAGE = [
  'SLACK WATER', '', ...HELP, '',
  '--seed N    PLAYS A CERTAIN WATCH. ITS NUMBER IS IN THE REPORT',
  '--calm      SWEEPS TAKE 8 SECONDS INSTEAD OF 4, A WATCH SIXTEEN MINUTES',
  '--help      THIS PAGE',
].join('\n')

const OPTIONS = { seed: { type: 'string' }, calm: { type: 'boolean' }, help: { type: 'boolean' } }

/** `{ seed, calm, help }`, each only if it was given, or `{ problem }`. */
export function readOptions() {
  try {
    const { seed, ...others } = parseArgs({ options: OPTIONS }).values
    if (seed === undefined) return others
    return /^\d{1,9}$/.test(seed) ? { ...others, seed: Number(seed) } : { problem: '--seed takes a number of up to nine digits' }
  } catch (error) {
    return { problem: error.message.split('\n')[0] }
  }
}
