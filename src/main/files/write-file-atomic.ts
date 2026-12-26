import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** What a file gets that nobody asks more of; the umask takes away from it. */
export const ORDINARY_MODE = 0o666

/** Readers see the old file or the new one, never half of it, even if the app dies while writing. */
export function writeFileAtomic(path: string, content: string, mode = ORDINARY_MODE): void {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  try {
    // One that a crash has left behind would keep its own mode.
    rmSync(temporary, { force: true })
    writeFileSync(temporary, content, { mode })
    renameSync(temporary, path)
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
}
