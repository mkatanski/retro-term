import { chmodSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomic } from '../files/write-file-atomic'
import retroScript from './retro.sh?raw'

/**
 * Programs that Retro-Term brings, in the first of these folders that can be in PATH. A function of the interactive shell would do for whoever
 * types, but scripts do not know it, and they are what `retro` is for.
 */
export function installCommands(folders: readonly string[]): string | null {
  let problem: unknown = 'no folder without a blank in its name'
  for (const folder of folders.filter(isPlain)) {
    try {
      const retro = join(folder, 'retro')
      writeFileAtomic(retro, `#!/bin/sh\n${retroScript}\n_retro_term_retro "$@"\n`)
      chmodSync(retro, 0o755)
      return folder
    } catch (error) {
      problem = error
    }
  }
  console.warn('Shells will start without the command retro:', problem)
  return null
}

/**
 * A colon ends a folder in PATH. A blank would break what people have written without quotes, `setenv PATH x:$PATH` in
 * tcsh or `PATH=$(PATH):x` in a Makefile, and so "Application Support" is no place for it.
 */
const isPlain = (folder: string): boolean => !/[\s:]/.test(folder)

const SYSTEM_PATH = '/usr/bin:/bin:/usr/sbin:/sbin'

/** Ours comes last: whatever the user has under the same name wins. */
export function pathWith(folder: string | null, path = SYSTEM_PATH): Readonly<Record<string, string>> {
  if (folder === null) return {}
  return { PATH: [...path.split(':').filter((part) => part !== folder), folder].join(':') }
}
